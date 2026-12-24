import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { runScheduled } from '../src/index';
import { Database } from '../src/shared/db';
import { signSession } from '../src/shared/utils';
import { NOW, resetDb, row, seedUser } from './helpers';
import readme from '../README.md?raw';

beforeEach(resetDb);

describe('adoption route (FR-04)', () => {
    it('starts the new pet with an empty, unlocked tally', async () => {
        await seedUser('u1');
        await env.DB.prepare("INSERT INTO trait_tally VALUES ('u1', 9, 8, 0, 7, 0, 0, 1)").run();
        const session = await signSession('u1', env.SESSION_SIGNING_KEY);
        await new Database(env.DB).createSession('u1', session, NOW + 10 * 365 * 86400);

        const ctx = createExecutionContext();
        const response = await worker.fetch(new Request('https://example.com/api/pet', {
            method: 'POST',
            headers: { Cookie: `session=${session}`, 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'name=Bit&difficulty=hard',
        }), env as any, ctx);
        await waitOnExecutionContext(ctx);

        expect(response.status).toBe(302);
        expect(await row('SELECT solo_commit_score AS s, is_locked AS l FROM trait_tally')).toEqual({ s: 0, l: 0 });
    });
});

describe('cron (NFR-06)', () => {
    it('logs a failed task without stopping the others', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        await env.DB.prepare("INSERT INTO oauth_states VALUES ('old', 0)").run();
        const broken = {
            prepare: (sql: string) => {
                if (sql.includes('FROM users u JOIN pets')) throw new Error('D1_ERROR: injected');
                return env.DB.prepare(sql);
            },
        } as unknown as D1Database;

        await runScheduled({ ...env, DB: broken } as any);

        expect(await row('SELECT COUNT(*) AS n FROM oauth_states')).toEqual({ n: 0 });
        expect(JSON.parse(error.mock.calls[0][0])).toMatchObject({ msg: 'sync failed', errorCode: 'DB_ERROR' });
        error.mockRestore();
        log.mockRestore();
    });
});

describe('README card URL (FR-05)', () => {
    it('shows the path that serves the card, in both languages', async () => {
        const urls = [...readme.matchAll(/https:\/\/gitchi\.dev(\/api\/[^)\s]*)/g)].map((m) => m[1]);
        const ctx = createExecutionContext();
        const response = await worker.fetch(new Request(`https://example.com${urls[0]}`), env as any, ctx);
        await waitOnExecutionContext(ctx);

        expect(urls).toEqual(Array(2).fill('/api/card/YOUR_GITHUB_USERNAME'));
        expect(response.headers.get('Content-Type')).toBe('image/svg+xml');
        expect(readme).not.toContain('/api/pet/card');
    });
});
