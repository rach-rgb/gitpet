import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../src/github/events';
import { syncAndDecay } from '../src/pet/sync';
import { createLogger } from '../src/shared/logger';
import { apiEvent, DAY, json, NOW, resetDb, row, seedPet, seedUser, TOKEN } from './helpers';

let lines: string[] = [];
const logger = createLogger('test', (_, line) => lines.push(line));
const run = (fetcher: Fetcher, extra: { DB?: D1Database; timeoutMs?: number } = {}) => syncAndDecay(
    { DB: extra.DB ?? env.DB, TOKEN_ENCRYPTION_KEY: env.TOKEN_ENCRYPTION_KEY },
    { now: NOW, fetcher, logger, timeoutMs: extra.timeoutMs },
);
const logged = (msg: string) => lines.map((l) => JSON.parse(l)).filter((l) => l.msg === msg);

async function adopt(id: string, options: Parameters<typeof seedPet>[1] = {}) {
    await seedUser(id);
    await seedPet(id, options);
}

/** Counts D1 queries the way Cloudflare does: a batch is one. */
function countingDb() {
    let calls = 0;
    const wrap = (stmt: D1PreparedStatement): any => ({
        raw: stmt,
        bind: (...args: unknown[]) => wrap(stmt.bind(...args)),
        run: () => (calls++, stmt.run()),
        all: () => (calls++, stmt.all()),
        first: () => (calls++, stmt.first()),
    });
    const db = {
        prepare: (sql: string) => wrap(env.DB.prepare(sql)),
        batch: (statements: any[]) => (calls++, env.DB.batch(statements.map((s) => s.raw))),
    } as unknown as D1Database;
    return { db, calls: () => calls };
}

beforeEach(async () => {
    lines = [];
    await resetDb();
});

describe('failure handling (FR-06, FR-07, NFR-06)', () => {
    it.each([
        [401, 'GH_AUTH'], [403, 'GH_LIMIT'], [429, 'GH_LIMIT'], [500, 'GH_HTTP'],
    ])('saves nothing on HTTP %i', async (status, errorCode) => {
        await adopt('u1', { condition: 50, lastSyncedAt: NOW - DAY });

        const summary = await run(async () => json({}, status));

        expect(summary).toEqual({ succeeded: 0, failed: 1 });
        expect(await row('SELECT hunger, last_synced_at FROM pets')).toEqual({ hunger: 50, last_synced_at: NOW - DAY });
        expect(await row('SELECT last_sync, last_sync_attempt_at AS a FROM users')).toEqual({ last_sync: 0, a: NOW });
        expect(logged('pet sync failed')[0]).toMatchObject({ userId: 'u1', errorCode, status });
    });

    it('treats a slow response and a malformed body as failures', async () => {
        await adopt('u1');
        const hang: Fetcher = (_, init) => new Promise((_resolve, reject) => {
            init.signal!.addEventListener('abort', () => reject(init.signal!.reason));
        });

        await run(hang, { timeoutMs: 20 });
        await run(async () => json({ message: 'nope' }));

        expect(logged('pet sync failed').map((l) => l.errorCode)).toEqual(['GH_TIMEOUT', 'GH_FORMAT']);
    });

    it('keeps one failure away from the other pets', async () => {
        await adopt('bad');
        await adopt('good');

        const summary = await run(async (url) => url.includes('name-bad') ? json({}, 401) : json([apiEvent('a')]));

        expect(summary).toEqual({ succeeded: 1, failed: 1 });
        expect(await row("SELECT xp FROM pets WHERE user_id = 'good'")).toEqual({ xp: 10 });
    });

    it('reports a token that cannot be decrypted', async () => {
        await seedUser('u1', { token: 'mock-token' });
        await seedPet('u1');

        await run(async () => json([]));

        expect(logged('pet sync failed')[0].errorCode).toBe('TOKEN_DECRYPT');
    });

    it('applies everything exactly once after a failed save', async () => {
        await adopt('u1');
        const failing = {
            prepare: (sql: string) => env.DB.prepare(sql),
            batch: async () => { throw new Error('D1_ERROR: injected'); },
        } as unknown as D1Database;
        const fetcher = async () => json([apiEvent('a')]);

        await run(fetcher, { DB: failing });
        expect(await row('SELECT xp FROM pets')).toEqual({ xp: 0 });
        await run(fetcher);
        await run(fetcher);

        expect(await row('SELECT xp FROM pets')).toEqual({ xp: 10 });
        expect(await row('SELECT COUNT(*) AS n FROM activity_log WHERE github_event_id IS NOT NULL')).toEqual({ n: 1 });
    });
});

describe('paging (FR-06)', () => {
    it('scores 150 unprocessed events', async () => {
        await adopt('u1');
        const all = Array.from({ length: 150 }, (_, i) => apiEvent(`e${i}`));
        const pages: string[] = [];

        await run(async (url) => {
            pages.push(url);
            const page = Number(new URL(url).searchParams.get('page'));
            return json(all.slice((page - 1) * 100, page * 100));
        });

        expect(pages).toHaveLength(2);
        expect(pages[0]).toContain('/events/public?per_page=100&page=1');
        expect(await row('SELECT xp FROM pets')).toEqual({ xp: 1500 });
    });

    it('stops at a page that is already processed', async () => {
        await adopt('u1');
        const full = Array.from({ length: 100 }, (_, i) => apiEvent(`e${i}`));
        let requests = 0;
        const fetcher = async () => (requests++, json(full));

        await run(fetcher);
        requests = 0;
        await run(fetcher);

        expect(requests).toBe(1);
    });
});

describe('limits and logs (NFR-01, NFR-02)', () => {
    it('stays within 44 queries and 24 fetches for 8 evolving pets', async () => {
        for (let i = 0; i < 9; i++) await adopt(`u${i}`, { stage: 1, xp: 300, bornAt: NOW - 40 * DAY });
        const counter = countingDb();
        let fetches = 0;

        const summary = await run(async (url) => {
            fetches++;
            const page = Number(new URL(url).searchParams.get('page'));
            const user = url.split('/users/')[1].split('/')[0];
            return json(Array.from({ length: 100 }, (_, i) => apiEvent(`${user}-${page}-${i}`)));
        }, { DB: counter.db });

        expect(summary).toEqual({ succeeded: 8, failed: 0 });
        expect(await row('SELECT COUNT(*) AS n FROM pets WHERE stage = 2 AND trait IS NOT NULL')).toEqual({ n: 8 });
        expect(fetches).toBe(24);
        // 42 here plus the two cron cleanups makes the budget of 44.
        expect(counter.calls()).toBeLessThanOrEqual(42);
        expect(logged('sync finished')[0]).toMatchObject({ succeeded: 8, failed: 0, totalTargets: 9 });
    });

    it('never logs a token or a username', async () => {
        await adopt('u1');
        await run(async () => json({}, 401));
        await run(async () => { throw new Error(`boom ${TOKEN} name-u1`); });

        expect(lines.join('\n')).not.toContain(TOKEN);
        expect(lines.join('\n')).not.toContain('name-u1');
    });
});
