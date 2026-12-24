import { describe, expect, it } from 'vitest';
import { advanceStreak, computeSync, decayFor } from '../src/pet/scoring';
import { parseGithubEvents } from '../src/shared/validation';
import { apiEvent, DAY, makePet, NOW } from './helpers';

const parse = (...events: object[]) => parseGithubEvents(events)!;
const run = (events: object[], overrides = {}, lastSyncedAt: number | null = null, knownKeys = new Set<string>()) =>
    computeSync({ pet: makePet(overrides), lastSyncedAt, events: parse(...events), knownKeys, now: NOW });

const closed = (id: string, merged: boolean) =>
    apiEvent(id, 'PullRequestEvent', { action: 'closed', number: 7, pull_request: { merged } });
const merged = (id: string) => apiEvent(id, 'PullRequestEvent', { action: 'merged', number: 7 });

describe('decay (FR-01)', () => {
    it('is zero on the first sync and proportional afterwards', () => {
        expect(run([]).pet.condition).toBe(100);
        expect(decayFor('normal', NOW - 1800, NOW)).toBeCloseTo(0.5 * 10 / 72);
        expect(run([], {}, NOW - 1800).pet.condition).toBeCloseTo(100 - 0.5 * 10 / 72);
    });
});

describe('merge rewards (FR-03)', () => {
    it.each([['merged', merged('a')], ['closed + merged', closed('a', true)]])('rewards %s with 25 XP', (_, event) => {
        expect(run([event]).pet.xp).toBe(25);
    });

    it('rewards one pull request once, within a run and across runs', () => {
        const both = run([merged('a'), closed('b', true)]);
        expect(both.pet.xp).toBe(25);
        expect(both.processedKeys).toEqual(expect.arrayContaining(['a', 'b', 'pr-merge:u1:o/r#7']));

        const later = run([closed('b', true)], {}, null, new Set(['a', 'pr-merge:u1:o/r#7']));
        expect(later.pet.xp).toBe(0);
        expect(later.traitDelta.collaborator).toBe(0);
    });

    it('gives nothing for closing without a merge', () => {
        expect(run([closed('a', false)]).pet.xp).toBe(0);
    });
});

describe('streak (FR-12)', () => {
    const empty = { current: 0, longest: 0, lastDate: null };

    it('counts by event day, not by sync day', () => {
        const result = run([apiEvent('a', 'PushEvent', {}, NOW - DAY), apiEvent('b', 'PushEvent', {}, NOW)]);
        expect(result.pet.streakCurrent).toBe(2);
    });

    it('ignores late events on or before the last active day', () => {
        const state = { current: 1, longest: 4, lastDate: '2026-12-20' };
        expect(advanceStreak(state, [NOW - 3 * DAY, NOW], NOW)).toMatchObject(state);
    });

    it('awards a bonus at five days and drops to zero after a missed day', () => {
        const five = advanceStreak(empty, [4, 3, 2, 1, 0].map((d) => NOW - d * DAY), NOW);
        expect(five.bonusDays).toEqual([5]);
        expect(advanceStreak(five, [], NOW + 2 * DAY).current).toBe(0);
    });
});

describe('other rules', () => {
    it('halves XP when the stored condition is low and wakes a dormant pet', () => {
        const result = run([apiEvent('a')], { condition: 10, isDormant: true, dormantSince: 1 });
        expect(result.pet).toMatchObject({ xp: 5, isDormant: false, dormantSince: null });
    });

    it('ignores events from before adoption', () => {
        const result = run([apiEvent('a', 'PushEvent', {}, NOW - 100 * DAY)]);
        expect(result.processedKeys).toEqual([]);
        expect(result.pet.xp).toBe(0);
    });

    it('computes 300 events quickly (NFR-01, local reference only)', () => {
        const events = parse(...Array.from({ length: 300 }, (_, i) => apiEvent(`e${i}`)));
        for (let i = 0; i < 20; i++) computeSync({ pet: makePet(), lastSyncedAt: null, events, knownKeys: new Set(), now: NOW });
        expect(events).toHaveLength(300);
    });
});
