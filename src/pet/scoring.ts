/** Pure game rules for one sync. No I/O; the current time is an argument. */
import type { ActivityLog, Difficulty, Pet } from '../shared/types';
import type { GithubEvent } from '../shared/validation';
import {
    CONDITION_PENALTY_THRESHOLD, CONDITION_PER_ACTIVITY, REWARDS, Reward, STREAK_BONUS_EVERY, TraitAxis, XP_MULTIPLIER,
} from './rewards';

// Points per hour: easy 10 / 7 days, normal 10 / 3 days, hard 10 / 2 days.
const HOURLY_DECAY: Record<Difficulty, number> = { easy: 10 / 168, normal: 10 / 72, hard: 10 / 48 };

export interface Streak {
    current: number;
    longest: number;
    lastDate: string | null; // YYYY-MM-DD (UTC)
}

export interface SyncResult {
    userId: string;
    petId: string;
    now: number;
    processedKeys: string[];
    activities: ActivityLog[];
    traitDelta: Record<TraitAxis, number>;
    pet: Pick<Pet, 'condition' | 'xp' | 'streakCurrent' | 'streakLongest' | 'streakLastDate' | 'isDormant' | 'dormantSince'>;
}

export function rewardForEvent(event: GithubEvent): Reward | null {
    switch (event.type) {
        case 'PushEvent': return REWARDS.push;
        case 'PullRequestEvent':
            if (event.action === 'opened') return REWARDS.prOpened;
            return isMerge(event) ? REWARDS.prMerged : null;
        case 'PullRequestReviewEvent': return REWARDS.review;
        case 'IssueCommentEvent':
        case 'PullRequestReviewCommentEvent': return REWARDS.comment;
        case 'CreateEvent':
        case 'ForkEvent': return REWARDS.createFork;
        case 'IssuesEvent': return event.action === 'closed' ? REWARDS.issueClosed : null;
        default: return null;
    }
}

/** GitHub reports a merge as `merged`, or as `closed` with `pull_request.merged`. */
function isMerge(event: GithubEvent): boolean {
    return event.type === 'PullRequestEvent'
        && (event.action === 'merged' || (event.action === 'closed' && event.prMerged));
}

/** Extra processed key so one pull request is rewarded as merged only once. */
export function mergeKey(userId: string, event: GithubEvent): string | null {
    if (!isMerge(event) || !event.repoName || event.prNumber === null) return null;
    return `pr-merge:${userId}:${event.repoName}#${event.prNumber}`;
}

export function decayFor(difficulty: Difficulty, lastSyncedAt: number | null, now: number): number {
    if (lastSyncedAt === null) return 0;
    const hours = Math.max(0, now - lastSyncedAt) / 3600;
    return hours * (HOURLY_DECAY[difficulty] ?? HOURLY_DECAY.normal);
}

export function utcDate(seconds: number): string {
    return new Date(seconds * 1000).toISOString().slice(0, 10);
}

/**
 * Advances a streak by activity times (any order). A day on or before the last
 * active day changes nothing. `bonusDays` lists streak lengths that earn a bonus.
 */
export function advanceStreak(streak: Streak, activityTimes: number[], now: number): Streak & { bonusDays: number[] } {
    let { current, longest, lastDate } = streak;
    const bonusDays: number[] = [];

    for (const time of [...activityTimes].sort((a, b) => a - b)) {
        const day = utcDate(time);
        if (lastDate && day <= lastDate) continue;

        current = lastDate === utcDate(time - 86400) ? current + 1 : 1;
        lastDate = day;
        longest = Math.max(longest, current);
        if (current % STREAK_BONUS_EVERY === 0) bonusDays.push(current);
    }

    if (lastDate && lastDate < utcDate(now - 86400)) current = 0;
    return { current, longest, lastDate, bonusDays };
}

export function computeSync(input: {
    pet: Pet;
    lastSyncedAt: number | null;
    events: GithubEvent[];
    knownKeys: ReadonlySet<string>;
    now: number;
}): SyncResult {
    const { pet, lastSyncedAt, events, knownKeys, now } = input;

    // The stored condition (before decay) decides the penalty.
    const multiplier = (XP_MULTIPLIER[pet.difficulty] ?? 1) * (pet.condition < CONDITION_PENALTY_THRESHOLD ? 0.5 : 1);

    const keys = new Set<string>();
    const isKnown = (key: string) => knownKeys.has(key) || keys.has(key);
    const activities: ActivityLog[] = [];
    const traitDelta: Record<TraitAxis, number> = { coder: 0, collaborator: 0, explorer: 0 };
    const activityTimes: number[] = [];
    let xpGain = 0;
    let conditionBonus = 0;

    const activity = (fields: Pick<ActivityLog, 'eventType' | 'scoredAt' | 'xpDelta'> & Partial<ActivityLog>): ActivityLog => ({
        logId: crypto.randomUUID(),
        userId: pet.userId,
        petId: pet.petId,
        githubEventId: null,
        repoName: null,
        conditionDelta: 0,
        multiplier,
        commitCount: null,
        linesChanged: null,
        notes: null,
        ...fields,
    });

    for (const event of [...events].sort((a, b) => a.createdAt - b.createdAt)) {
        if (event.createdAt < pet.bornAt || isKnown(event.id)) continue;
        keys.add(event.id);

        const reward = rewardForEvent(event);
        if (!reward) continue;

        const merged = mergeKey(pet.userId, event);
        if (merged) {
            if (isKnown(merged)) continue;
            keys.add(merged);
        }

        const xp = reward.xp * multiplier;
        xpGain += xp;
        conditionBonus += CONDITION_PER_ACTIVITY;
        traitDelta[reward.axis] += 1;
        activityTimes.push(event.createdAt);
        activities.push(activity({
            eventType: event.type,
            githubEventId: event.id,
            repoName: event.repoName,
            conditionDelta: CONDITION_PER_ACTIVITY,
            xpDelta: Math.floor(xp),
            scoredAt: event.createdAt,
        }));
    }

    const streak = advanceStreak(
        { current: pet.streakCurrent, longest: pet.streakLongest, lastDate: pet.streakLastDate },
        activityTimes,
        now,
    );
    for (const days of streak.bonusDays) {
        const bonus = REWARDS.streak.xp * multiplier;
        xpGain += bonus;
        activities.push(activity({
            eventType: 'streak_bonus',
            xpDelta: Math.floor(bonus),
            scoredAt: now,
            notes: `${STREAK_BONUS_EVERY}-day streak (${days} days)`,
        }));
    }

    const decay = decayFor(pet.difficulty, lastSyncedAt, now);
    const condition = Math.max(0, Math.min(100, pet.condition + conditionBonus - decay));

    let { isDormant, dormantSince } = pet;
    if (xpGain > 0 && isDormant) {
        isDormant = false;
        dormantSince = null;
    } else if (xpGain === 0 && condition <= 0 && !isDormant) {
        isDormant = true;
        dormantSince = now;
    }

    return {
        userId: pet.userId,
        petId: pet.petId,
        now,
        processedKeys: [...keys],
        activities,
        traitDelta,
        pet: {
            condition,
            xp: pet.xp + xpGain,
            streakCurrent: streak.current,
            streakLongest: streak.longest,
            streakLastDate: streak.lastDate,
            isDormant,
            dormantSince,
        },
    };
}
