import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { computeSync } from '../src/pet/scoring';
import { Database } from '../src/shared/db';
import { parseGithubEvents } from '../src/shared/validation';
import { apiEvent, NOW, resetDb, row, seedPet, seedUser } from './helpers';

const db = new Database(env.DB);

beforeEach(resetDb);

describe('sync targets (FR-02)', () => {
    it('skips users without a pet and orders by the oldest attempt', async () => {
        for (let i = 0; i < 60; i++) await seedUser(`nopet-${i}`);
        await seedUser('a');
        await seedPet('a');
        await seedUser('b');
        await seedPet('b');
        await db.markSyncAttempt(['a'], NOW);

        const { targets, total } = await db.fetchSyncTargets(8);

        expect(targets.map((t) => t.userId)).toEqual(['b', 'a']);
        expect(total).toBe(2);
        expect((await db.fetchSyncTargets(1)).total).toBe(2);
    });
});

describe('applySync (FR-07)', () => {
    it('saves nothing when any statement fails', async () => {
        await seedUser('u1');
        await seedPet('u1');
        const { targets } = await db.fetchSyncTargets(1);
        const result = computeSync({
            pet: targets[0].pet, lastSyncedAt: null, knownKeys: new Set(), now: NOW,
            events: parseGithubEvents([apiEvent('a'), apiEvent('b')])!,
        });
        await env.DB.prepare("INSERT INTO processed_events VALUES ('b', 'u1', ?)").bind(NOW).run();

        await expect(db.applySync(result)).rejects.toThrow();

        expect(await row('SELECT COUNT(*) AS n FROM activity_log')).toEqual({ n: 0 });
        expect(await row('SELECT COUNT(*) AS n FROM processed_events')).toEqual({ n: 1 });
        expect(await row('SELECT xp, last_synced_at FROM pets')).toEqual({ xp: 0, last_synced_at: null });
    });

    it('adds to the trait tally only while it is unlocked', async () => {
        await seedUser('u1');
        await seedPet('u1');
        const { targets } = await db.fetchSyncTargets(1);
        const sync = (id: string) => db.applySync(computeSync({
            pet: targets[0].pet, lastSyncedAt: null, knownKeys: new Set(), now: NOW,
            events: parseGithubEvents([apiEvent(id)])!,
        }));

        await sync('a');
        await sync('b');
        await env.DB.prepare('UPDATE trait_tally SET is_locked = 1').run();
        await sync('c');

        expect(await row('SELECT solo_commit_score AS s FROM trait_tally')).toEqual({ s: 2 });
    });
});

describe('createPet (FR-04)', () => {
    it('resets the tally left by an earlier pet', async () => {
        await seedUser('u1');
        await env.DB.prepare(
            "INSERT INTO trait_tally VALUES ('u1', 9, 8, 0, 7, 0, 0, 1)",
        ).run();

        await db.createPet({ userId: 'u1', name: 'New', difficulty: 'normal' });

        expect(await db.fetchTraitTally('u1')).toMatchObject({
            soloCommitScore: 0, socialScore: 0, diversityScore: 0, isLocked: false,
        });
    });
});
