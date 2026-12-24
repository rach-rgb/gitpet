import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:test';
import { isPublicPath } from '../src/middleware/auth';
import { isAllowed } from '../src/middleware/rateLimit';
import { allowAll, form, send, sessionFor } from './auth-helpers';
import { resetDb, row, seedPet, seedUser } from './helpers';

beforeEach(async () => {
    await resetDb();
    vi.spyOn(console, 'log').mockImplementation(() => {});
});

describe('access control (NFR-05)', () => {
    it.each([
        ['GET', '/dashboard'], ['GET', '/onboarding'], ['GET', '/hall-of-fame'], ['POST', '/api/user/settings'],
        ['POST', '/api/user/delete'], ['POST', '/api/pet'], ['POST', '/api/pet/reset'],
        ['POST', '/api/pet/retire'], ['GET', '/not-a-route'],
    ])('requires a session for %s %s', async (method, path) => {
        const response = await send(path, { method });

        expect(response.status).toBe(302);
        expect(response.headers.get('Location')).toBe('/auth/login');
    });

    it('does not start a login for a favicon or other subresource', async () => {
        const response = await send('/favicon.ico', { headers: { 'Sec-Fetch-Dest': 'image' } });

        expect(response.status).toBe(401);
        expect(response.headers.get('Location')).toBeNull();
    });

    it.each(['/', '/guide', '/guide/', '/api/locale?lang=ko', '/api/card/nobody'])('keeps %s public', async (path) => {
        const response = await send(path);

        expect(response.headers.get('Location')).not.toBe('/auth/login');
        expect([200, 302]).toContain(response.status);
    });

    it('does not treat look-alike paths as public', () => {
        for (const path of ['/authx', '/api/cards', '/api/card', '/guide/x', '/api/locale/x']) {
            expect(isPublicPath(path), path).toBe(false);
        }
    });

    it('keeps debug routes closed', async () => {
        expect((await send('/debug')).status).toBe(403);
        expect((await send('/debug/login')).status).toBe(403);
    });

    it("refuses to retire another user's pet", async () => {
        await seedUser('owner');
        const petId = await seedPet('owner', { stage: 4 });
        await seedUser('other');

        const response = await send(`/api/pet/retire?petId=${petId}`, form(await sessionFor('other'), ''));

        expect(response.status).toBe(404);
        expect(await row('SELECT COUNT(*) AS n FROM pets')).toEqual({ n: 1 });
    });
});

describe('rate limits (FR-10)', () => {
    const statuses = async (times: number, path: () => string, init: RequestInit, overrides: object) => {
        const result: number[] = [];
        for (let i = 0; i < times; i++) result.push((await send(path(), init, overrides as any)).status);
        return result;
    };
    const fromIp = (ip: string) => ({ headers: { 'CF-Connecting-IP': ip } });
    const real = { LOGIN_LIMITER: (env as any).LOGIN_LIMITER, CARD_LIMITER: (env as any).CARD_LIMITER };

    it('refuses the sixth login from one address', async () => {
        const result = await statuses(6, () => '/auth/login', fromIp('10.0.0.1'), real);

        expect(result).toEqual([302, 302, 302, 302, 302, 429]);
        expect((await send('/auth/login', fromIp('10.0.0.2'), real)).status).toBe(302);
    });

    it('refuses the 61st card request for one username, whatever its case', async () => {
        let i = 0;
        const result = await statuses(61, () => `/api/card/${i++ % 2 ? 'Someone' : 'someone'}`, {}, real);

        expect(result.slice(0, 60)).toEqual(Array(60).fill(200));
        expect(result[60]).toBe(429);
        const refused = await send('/api/card/someone', {}, real);
        expect(refused.headers.get('Retry-After')).toBe('60');
        expect(refused.headers.get('Cache-Control')).toBe('no-store');
    });

    it('limits logins even when the binding allows everything', async () => {
        const result = await statuses(6, () => '/auth/login', fromIp('10.0.0.3'), { LOGIN_LIMITER: allowAll });

        expect(result).toEqual([302, 302, 302, 302, 302, 429]);
    });

    it('limits one card name even when the binding allows everything', async () => {
        const result = await statuses(61, () => '/api/card/busy', {}, { CARD_LIMITER: allowAll });

        expect(result.slice(0, 60)).toEqual(Array(60).fill(200));
        expect(result[60]).toBe(429);
    });

    it('refuses logins but serves cards when the limiter fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const broken = { limit: async () => { throw new Error('down'); } };

        expect((await send('/auth/login', {}, { LOGIN_LIMITER: broken })).status).toBe(429);
        expect((await send('/api/card/x', {}, { CARD_LIMITER: broken })).status).toBe(200);
    });

    it('falls back to memory with a warning when there is no binding', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const result: boolean[] = [];
        for (let i = 0; i < 6; i++) result.push(await isAllowed({}, 'login', 'fallback'));

        expect(result).toEqual([true, true, true, true, true, false]);
        expect(warn).toHaveBeenCalledTimes(1);
    });
});
