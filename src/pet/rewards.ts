/**
 * Single source of truth for activity rewards.
 * Used by the sync engine (scoring) and by the guide / tips UI (display),
 * so the numbers shown to users never drift from the real logic.
 */
export interface Reward {
    hunger: number;
    happiness: number;
    xp: number;
}

export const REWARDS = {
    push: { hunger: 15, happiness: 10, xp: 10 },
    /** Extra XP when a pushed commit message mentions test/fix. */
    pushQualityXp: 5,
    /** Extra fullness/XP when a commit message is longer than 20 characters. */
    pushDescriptive: { hunger: 5, xp: 5 },
    prOpened: { hunger: 10, happiness: 15, xp: 15 },
    prMerged: { hunger: 15, happiness: 30, xp: 25 },
    review: { hunger: 0, happiness: 20, xp: 15 },
    comment: { hunger: 0, happiness: 20, xp: 15 },
    createFork: { hunger: 5, happiness: 15, xp: 10 },
    issueClosed: { hunger: 0, happiness: 15, xp: 10 },
    multiRepo: { hunger: 8, happiness: 14, xp: 20 },
    streak: { hunger: 15, happiness: 15, xp: 30 },
} as const;

export const STREAK_BONUS_EVERY = 5;

export const XP_MULTIPLIER = { easy: 1.2, normal: 1.0, hard: 0.8 } as const;

/** Fullness / happiness thresholds below which XP gain is halved. */
export const PENALTY_THRESHOLD = { hunger: 40, happiness: 30 } as const;
