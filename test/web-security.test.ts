import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ASSETS, assetUrl } from '../src/shared/assets';
import { form, send, sessionFor } from './auth-helpers';
import { resetDb, row, seedPet, seedUser } from './helpers';

const count = async (table: string) => (await row<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`)).n;
const debugOn = { ENABLE_DEBUG_LOGIN: 'true' };

let logs: string[] = [];
const audited = () => logs.map((l) => JSON.parse(l)).filter((e) => e.msg === 'audit').map((e) => e.action);

beforeEach(async () => {
    await resetDb();
    logs = [];
    for (const method of ['log', 'warn', 'error'] as const) {
        vi.spyOn(console, method).mockImplementation((line: string) => void logs.push(line));
    }
});

afterEach(() => vi.restoreAllMocks());

async function userWithPet(options: Parameters<typeof seedPet>[1] = {}) {
    await seedUser('u1');
    const petId = await seedPet('u1', options);
    return { petId, cookie: await sessionFor('u1') };
}

const brokenDb = {
    prepare: () => { throw new Error('D1_ERROR: injected'); },
} as unknown as D1Database;

describe('security headers (NFR-03, FR-11)', () => {
    const HTML = "script-src 'self'; style-src 'self'";
    const SVG = "default-src 'none'; style-src 'unsafe-inline'";
    const OTHER = "default-src 'none'; frame-ancestors 'none'";

    const expectHeaders = (response: Response, policy: string) => {
        expect(response.headers.get('Content-Security-Policy')).toContain(policy);
        expect(response.headers.get('Strict-Transport-Security')).toBe('max-age=31536000; includeSubDomains');
        expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
        expect(response.headers.get('X-Frame-Options')).toBe('DENY');
        expect(response.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    };

    it.each<[string, number, string, string, RequestInit, Record<string, unknown>]>([
        ['a page', 200, HTML, '/', {}, {}],
        ['a card', 200, SVG, '/api/card/nobody', {}, {}],
        ['a redirect', 302, OTHER, '/dashboard', {}, {}],
        ['a refused subresource', 401, OTHER, '/x.png', { headers: { 'Sec-Fetch-Dest': 'image' } }, {}],
        ['a closed debug route', 403, OTHER, '/debug', {}, {}],
        ['a missing asset', 404, OTHER, '/assets/nope.js', {}, {}],
        ['a large body', 413, OTHER, '/api/pet', { method: 'POST', body: 'x'.repeat(16 * 1024 + 1) }, {}],
        ['a rate limit', 429, OTHER, '/api/card/x', {}, { CARD_LIMITER: { limit: async () => ({ success: false }) } }],
        ['a server error', 500, OTHER, '/api/card/x', {}, { DB: brokenDb }],
    ])('are set on %s', async (_, status, policy, path, init, overrides) => {
        const response = await send(path, init, overrides);

        expect(response.status).toBe(status);
        expectHeaders(response, policy);
    });

    it('lets the private-tracking form reach GitHub and nothing else', async () => {
        const policy = (await send('/')).headers.get('Content-Security-Policy')!;

        expect(policy).toContain("form-action 'self' https://github.com");
        expect(policy).not.toContain('unsafe-');
    });
});

describe('assets', () => {
    it.each(['app.js', 'app.css'] as const)('serves %s without a session and caches the current version', async (name) => {
        const current = await send(assetUrl(name));
        const stale = await send(`/assets/${name}?v=old`);

        expect(current.status).toBe(200);
        expect(current.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
        expect(await current.text()).toBe(ASSETS[name].body);
        expect(stale.status).toBe(200);
        expect(stale.headers.get('Cache-Control')).toBe('no-cache');
    });

    it('does not treat inherited names as assets', async () => {
        expect((await send('/assets/constructor')).status).toBe(404);
    });
});

describe('pages have nothing inline or external (FR-11, NFR-08)', () => {
    const check = (html: string) => {
        expect(html).not.toMatch(/\sstyle\s*=/i);
        expect(html).not.toMatch(/<style/i);
        expect(html).not.toMatch(/<script(?![^>]*\ssrc=)/i);
        expect(html).not.toMatch(/<[^>]*\son[a-z]+\s*=/i);
        expect(html).not.toMatch(/<(link|script|img)[^>]*\s(href|src)="(https?:)?\/\//i);
        expect(html).toContain(assetUrl('app.js'));
        expect(html).toContain(assetUrl('app.css'));
    };

    const page = async (path: string, cookie = '', overrides = {}) =>
        (await send(path, { headers: { Cookie: cookie } }, overrides)).text();

    it('on public pages, the login failure page and a toast', async () => {
        check(await page('/'));
        check(await page('/guide'));
        check(await page('/auth/callback'));
        check(await page('/?notice=logged_out'));
    });

    it('on onboarding', async () => {
        await seedUser('u1');
        check(await page('/onboarding', await sessionFor('u1')));
    });

    it.each([0, 4])('on the dashboard at stage %i', async (stage) => {
        const { cookie, petId } = await userWithPet({ stage, condition: 20 });
        await env.DB.prepare(`
            INSERT INTO activity_log (log_id, user_id, pet_id, event_type, github_event_id, repo_name, hunger_delta, happiness_delta, xp_delta, multiplier, scored_at)
            VALUES ('a1', 'u1', ?, 'PushEvent', 'e1', 'o/r', 5, 0, 10, 1, ?)
        `).bind(petId, Math.floor(Date.now() / 1000)).run();

        const html = await page('/dashboard', cookie);

        check(html);
        expect(html).toContain('<rect class="meter-fill" width="20%"');
        expect(html).toContain('data-testid="share-copy-button"');
    });

    it('on the hall of fame, with a retired pet', async () => {
        const { cookie, petId } = await userWithPet({ stage: 4 });
        await env.DB.prepare(`UPDATE pets SET trait = 'sprinter'`).run();
        await send(`/api/pet/retire?petId=${petId}`, form(cookie, ''));

        check(await page('/hall-of-fame', cookie));
    });

    it('on the debug dashboard', async () => {
        await seedUser('mock-user-123');
        await seedPet('mock-user-123');
        check(await page('/debug?msg=hi', '', debugOn));
    });

    it('and the stylesheet loads nothing from elsewhere', () => {
        expect(ASSETS['app.css'].body).not.toMatch(/@import|url\(/i);
    });

    it('escapes server values placed in data- attributes', async () => {
        const { cookie } = await userWithPet();
        await env.DB.prepare(`UPDATE users SET github_username = '"><b>x'`).run();

        const html = await page('/dashboard', cookie);

        expect(html).not.toContain('<b>x');
        expect(html).toContain('data-expect="&quot;&gt;&lt;b&gt;x"');
    });

    it('shows no toast for an unknown notice', async () => {
        expect(await page('/?notice=constructor')).not.toContain('id="toast"');
    });
});

describe('input validation (NFR-04)', () => {
    it.each([
        ['name=' + 'x'.repeat(21), 'err_input'],
        ['name=Bit&difficulty=extreme', 'err_input'],
        ['name=+++', 'err_name'],
        ['difficulty=easy', 'err_name'],
    ])('does not adopt with %s', async (body, notice) => {
        await seedUser('u1');

        const response = await send('/api/pet', form(await sessionFor('u1'), body));

        expect(response.headers.get('Location')).toBe(`/onboarding?notice=${notice}`);
        expect(await count('pets')).toBe(0);
    });

    it('uses normal difficulty when none is sent', async () => {
        await seedUser('u1');

        await send('/api/pet', form(await sessionFor('u1'), 'name=Bit'));

        expect(await row('SELECT difficulty AS d FROM pets')).toEqual({ d: 'normal' });
    });

    it('keeps the grant when the private setting is not true or false', async () => {
        const { cookie } = await userWithPet();

        const response = await send('/api/user/settings', form(cookie, 'allowPrivateRepos=no'));

        expect(response.headers.get('Location')).toBe('/dashboard?notice=err_input');
        expect(await row("SELECT token_encrypted <> '' AS kept FROM users")).toEqual({ kept: 1 });
    });

    it.each(['', '?petId=a%20b', '?petId=' + 'a'.repeat(65)])('refuses to retire with "%s"', async (query) => {
        const { cookie } = await userWithPet({ stage: 4 });

        const response = await send(`/api/pet/retire${query}`, form(cookie, ''));

        expect(response.status).toBe(400);
        expect(await count('pets')).toBe(1);
    });

    it('changes nothing when the body is over 16 KB', async () => {
        await seedUser('u1');

        const response = await send('/api/pet', form(await sessionFor('u1'), `name=Bit&pad=${'x'.repeat(16 * 1024)}`));

        expect(response.status).toBe(413);
        expect(await count('pets')).toBe(0);
    });

    it('answers a card for an impossible username without a query', async () => {
        const response = await send('/api/card/a.b', {}, { DB: brokenDb });

        expect(response.status).toBe(200);
        expect(response.headers.get('Content-Type')).toBe('image/svg+xml');
    });

    it('still finds the mock user, whose name has an underscore', async () => {
        const { cookie } = await userWithPet();
        await env.DB.prepare("UPDATE users SET github_username = 'demo_user'").run();

        const card = await (await send('/api/card/demo_user', { headers: { Cookie: cookie } })).text();
        const placeholder = await (await send('/api/card/nobody')).text();

        expect(card).not.toBe(placeholder);
    });

    it.each([
        ['/debug/stats', 'condition=101&xp=1&stage=2&trait='],
        ['/debug/stats', 'condition=50&xp=abc&stage=2&trait='],
        ['/debug/stats', 'condition=50&xp=1&stage=5&trait='],
        ['/debug/stats', 'condition=50&xp=1&stage=2&trait=wizard'],
        ['/debug/activity', 'type=DELETE'],
    ])('refuses %s with %s', async (path, body) => {
        await seedUser('mock-user-123');
        await seedPet('mock-user-123', { condition: 70 });

        const response = await send(path, form('', body), debugOn);

        expect(response.status).toBe(400);
        expect(await row('SELECT hunger AS c, stage AS s FROM pets')).toEqual({ c: 70, s: 0 });
        expect(await count('activity_log')).toBe(0);
    });

    it('accepts valid debug stats', async () => {
        await seedUser('mock-user-123');
        await seedPet('mock-user-123');

        const response = await send('/debug/stats', form('', 'condition=40&xp=120&stage=2&trait='), debugOn);

        expect(response.status).toBe(302);
        expect(await row('SELECT hunger AS c, xp, stage AS s, trait AS t FROM pets')).toEqual({ c: 40, xp: 120, s: 2, t: null });
    });
});

describe('audit records (NFR-09)', () => {
    it('records adoption and reset, and only when something changed', async () => {
        await seedUser('u1');
        const cookie = await sessionFor('u1');

        await send('/api/pet', form(cookie, 'name=Bit'));
        await send('/api/pet', form(cookie, 'name=Again'));
        await send('/api/pet/reset', form(cookie, 'confirm=RESET'));
        await send('/api/pet/reset', form(cookie, 'confirm=RESET'));

        expect(audited()).toEqual(['pet_created', 'pet_reset']);
    });

    it('records retirement only when the pet could retire', async () => {
        const { cookie, petId } = await userWithPet({ stage: 2 });

        await send(`/api/pet/retire?petId=${petId}`, form(cookie, ''));
        expect(audited()).toEqual([]);

        await env.DB.prepare('UPDATE pets SET stage = 4').run();
        await send(`/api/pet/retire?petId=${petId}`, form(cookie, ''));
        expect(audited()).toEqual(['pet_retired']);
    });
});
