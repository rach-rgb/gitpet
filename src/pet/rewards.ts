/**
 * Single source of truth for activity rewards.
 * Used by the sync engine (scoring) and by the guide / tips UI (display),
 * so the numbers shown to users never drift from the real logic.
 *
 * Rules in one line each:
 *  - XP: every activity gives XP by tier (basic / collaboration / achievement).
 *  - Condition: every XP-earning activity restores CONDITION_PER_ACTIVITY.
 *  - Trait: every activity adds +1 to one of three styles (coder / collaborator / explorer).
 */
export type TraitAxis = 'coder' | 'collaborator' | 'explorer';

export interface Reward {
    xp: number;
    axis: TraitAxis;
}

export const XP_TIER = { basic: 10, collab: 15, achievement: 25 } as const;

export const REWARDS = {
    push: { xp: XP_TIER.basic, axis: 'coder' },
    createFork: { xp: XP_TIER.basic, axis: 'explorer' },
    issueClosed: { xp: XP_TIER.basic, axis: 'explorer' },
    prOpened: { xp: XP_TIER.collab, axis: 'collaborator' },
    review: { xp: XP_TIER.collab, axis: 'collaborator' },
    comment: { xp: XP_TIER.collab, axis: 'collaborator' },
    prMerged: { xp: XP_TIER.achievement, axis: 'collaborator' },
    /** Bonus XP only; the streak never changes condition or trait. */
    streak: { xp: 30 },
} as const satisfies Record<string, { xp: number; axis?: TraitAxis }>;

/** Condition restored by each XP-earning activity (capped at 100). */
export const CONDITION_PER_ACTIVITY = 10;

export const STREAK_BONUS_EVERY = 5;

export const XP_MULTIPLIER = { easy: 1.2, normal: 1.0, hard: 0.8 } as const;

/** Condition below which XP gain is halved. */
export const CONDITION_PENALTY_THRESHOLD = 40;

/** Which stored tally column each visible axis feeds. */
export const AXIS_TRAIT = { coder: 'lone_coder', collaborator: 'collaborator', explorer: 'architect' } as const;
