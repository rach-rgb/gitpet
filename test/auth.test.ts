import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GithubAuth, pkceChallenge } from '../src/auth/github';
import { Database } from '../src/shared/db';
import { decryptToken } from '../src/shared/utils';
import { form, send, sessionFor } from './auth-helpers';
import { json, resetDb, row, seedPet, seedUser, TOKEN } from './helpers';

const db = new Database(env.DB);
const count = async (table: string) => (await row<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`)).n;

let logs: string[] = [];

beforeEach(async () => {
    await resetDb();
    logs = [];
    for (const method of ['log', 'warn', 'error'] as const) {
        vi.spyOn(console, method).mockImplementation((line: string) => void logs.push(line));
    }
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

/** Starts a login and returns what the browser and GitHub would hold. */
async function startLogin(path = '/auth/login') {
    const response = await send(path);
    const url = new URL(response.headers.get('Location')!);
    const cookies = response.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    return { url, cookies, state: url.searchParams.get('state')!, setCookies: response.headers.getSetCookie() };
}

function stubGithub(scope: string) {
    const requests: Array<{ url: string; body: any }> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
        requests.push({ url, body: init.body ? JSON.parse(init.body as string) : null });
        return url.endsWith('/access_token')
            ? json({ access_token: TOKEN, scope })
            : json({ id: 42, login: 'octocat' });
    });
    return requests;
}

const callback = (state: string, cookies: string) =>
    send(`/auth/callback?code=secret-code&state=${state}`, { headers: { Cookie: cookies } });

describe('login (FR-08)', () => {
    it('binds state and PKCE to this browser and records the granted scope', async () => {
        const login = await startLogin('/auth/login?private=true');
        const requests = stubGithub('read:user,repo');

        const response = await callback(login.state, login.cookies);

        expect(response.status).toBe(302);
        expect(response.headers.get('Location')).toBe('/onboarding');
        expect(login.setCookies.join()).toContain('__Host-oauth_state=');
        expect(login.url.searchParams.get('code_challenge_method')).toBe('S256');
        expect(await pkceChallenge(requests[0].body.code_verifier)).toBe(login.url.searchParams.get('code_challenge'));
        expect(await row('SELECT allow_private_repos AS p FROM users')).toEqual({ p: 1 });
        expect(await count('sessions')).toBe(1);
        expect(logs.join('\n')).toContain('private_enabled');
    });

    it('turns private tracking off when the new token lacks repo', async () => {
        await seedUser('u1', { githubId: 42 });
        await env.DB.prepare('UPDATE users SET allow_private_repos = 1').run();
        const login = await startLogin();
        stubGithub('read:user');

        await callback(login.state, login.cookies);

        expect(await row('SELECT allow_private_repos AS p FROM users')).toEqual({ p: 0 });
    });

    it('rejects a callback without the cookie and keeps the stored state', async () => {
        const login = await startLogin();
        stubGithub('read:user');

        const response = await callback(login.state, '');

        expect(response.status).toBe(403);
        expect(await response.text()).toContain('data-testid="login-failed-retry-link"');
        expect(await count('sessions')).toBe(0);
        expect(await count('oauth_states')).toBe(1);
    });

    it('rejects a state started by another browser', async () => {
        const victim = await startLogin();
        const attacker = await startLogin();
        stubGithub('read:user');

        expect((await callback(attacker.state, victim.cookies)).status).toBe(403);
        expect((await callback(attacker.state, attacker.cookies)).status).toBe(302);
    });

    it('accepts a state only once and only for 10 minutes', async () => {
        const login = await startLogin();
        stubGithub('read:user');

        expect((await callback(login.state, login.cookies)).status).toBe(302);
        expect((await callback(login.state, login.cookies)).status).toBe(403);

        await env.DB.prepare("INSERT INTO oauth_states VALUES ('old', ?)")
            .bind(Math.floor(Date.now() / 1000) - 601).run();
        expect(await db.consumeOAuthState('old')).toBe(false);
    });

    it('answers 502 when GitHub fails and logs no secrets', async () => {
        const login = await startLogin();
        vi.stubGlobal('fetch', async () => json({ error: 'bad_verification_code' }));

        expect((await callback(login.state, login.cookies)).status).toBe(502);

        const ok = await startLogin();
        stubGithub('read:user');
        await callback(ok.state, ok.cookies);
        const all = logs.join('\n');
        expect(all).toContain('login_failed');
        expect(all).toContain('login_success');
        for (const secret of [TOKEN, 'secret-code', 'octocat', ok.state, 'client-secret']) {
            expect(all).not.toContain(secret);
        }
        expect((await decryptToken((await row<any>('SELECT token_encrypted AS t FROM users')).t, env.TOKEN_ENCRYPTION_KEY))).toBe(TOKEN);
    });
});

describe('grant revocation (FR-09)', () => {
    async function privateUser() {
        await seedUser('u1');
        await env.DB.prepare('UPDATE users SET allow_private_repos = 1').run();
        return sessionFor('u1');
    }
    const turnOff = (cookie: string) => send('/api/user/settings', form(cookie, 'allowPrivateRepos=false'));

    it.each([204, 422])('forgets the grant when GitHub answers %i', async (status) => {
        const cookie = await privateUser();
        const requests: Array<{ url: string; init: RequestInit }> = [];
        vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
            requests.push({ url, init });
            return new Response(null, { status });
        });

        const response = await turnOff(cookie);

        expect(response.headers.get('Location')).toBe('/?notice=private_off_relogin');
        expect(requests[0].url).toBe('https://api.github.com/applications/client-id/grant');
        expect(requests[0].init.method).toBe('DELETE');
        expect(JSON.parse(requests[0].init.body as string)).toEqual({ access_token: TOKEN });
        expect(await row('SELECT token_encrypted AS t, allow_private_repos AS p FROM users')).toEqual({ t: '', p: 0 });
        expect(await count('sessions')).toBe(0);
    });

    it.each([
        ['an error status', async () => new Response(null, { status: 500 })],
        ['a network error', async () => { throw new Error('offline'); }],
    ])('changes nothing on %s', async (_, fetcher) => {
        const cookie = await privateUser();
        vi.stubGlobal('fetch', fetcher);

        const response = await turnOff(cookie);

        expect(response.headers.get('Location')).toBe('/dashboard?notice=err_revoke');
        expect(await row('SELECT allow_private_repos AS p FROM users')).toEqual({ p: 1 });
        expect(await count('sessions')).toBe(1);
        expect(logs.join('\n')).toContain('grant_revoke_failed');
    });

    it('deletes the account even when revocation fails', async () => {
        const cookie = await privateUser();
        vi.stubGlobal('fetch', async () => new Response(null, { status: 500 }));

        await send('/api/user/delete', form(cookie, 'confirm=name-u1'));

        expect(await count('users')).toBe(0);
        expect(logs.join('\n')).toContain('account_deleted');
    });

    it('gives up on a slow GitHub after the time limit', async () => {
        const hang = (_: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
            init.signal!.addEventListener('abort', () => reject(init.signal!.reason));
        });
        const auth = new GithubAuth('id', 'secret', hang, 20);

        await expect(auth.fetchUserData('t')).rejects.toMatchObject({ code: 'GH_TIMEOUT' });
        expect(await auth.revokeGrant('t')).toBe(false);
    });

    it('asks for confirmation before enabling private tracking', async () => {
        await seedUser('u1');
        await seedPet('u1');

        const html = await (await send('/dashboard', { headers: { Cookie: await sessionFor('u1') } })).text();

        expect(html).toContain('data-testid="settings-private-enable-button"');
        expect(html).toContain('data-testid="private-dialog-confirm-button"');
    });
});
