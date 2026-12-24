/**
 * Strict input validation: each function returns null for anything invalid.
 */
import type { Locale } from './i18n';
import { PetStage, PetTrait, type Difficulty } from './types';

export interface GithubEvent {
    id: string;
    type: string;
    /** Unix seconds. */
    createdAt: number;
    repoName: string | null;
    action: string | null;
    prNumber: number | null;
    prMerged: boolean;
}

export function parsePetName(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const name = value.trim().replace(/\s+/g, ' ');
    return name.length >= 1 && name.length <= 20 ? name : null;
}

export function parseDifficulty(value: unknown): Difficulty | null {
    return value === 'easy' || value === 'normal' || value === 'hard' ? value : null;
}

export function parseLocale(value: unknown): Locale | null {
    return value === 'ko' || value === 'en' ? value : null;
}

/**
 * GitHub login: letters, digits and hyphens, at most 39 characters.
 * The underscore is for the local mock user `demo_user`.
 */
export function parseUsername(value: unknown): string | null {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{1,39}$/.test(value) ? value : null;
}

export function parsePetId(value: unknown): string | null {
    return typeof value === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(value) ? value : null;
}

export function parseFlag(value: unknown): boolean | null {
    return value === 'true' ? true : value === 'false' ? false : null;
}

/** A plain decimal number within [min, max]. */
function parseNumber(value: unknown, min: number, max: number): number | null {
    if (typeof value !== 'string' || !/^\d{1,10}(\.\d{1,6})?$/.test(value)) return null;
    const number = Number(value);
    return number >= min && number <= max ? number : null;
}

const DEBUG_TRAITS = ['lone_coder', 'collaborator', 'craftsman', 'architect', 'sprinter'];
const DEBUG_ACTIVITIES = ['PUSH', 'PR_OPEN', 'PR_MERGE', 'REVIEW'];

export interface DebugStats {
    condition: number;
    xp: number;
    stage: PetStage;
    trait: PetTrait | null;
}

export function parseDebugStats(body: Record<string, unknown>): DebugStats | null {
    const condition = parseNumber(body.condition, 0, 100);
    const xp = parseNumber(body.xp, 0, 1_000_000_000);
    const stage = parseNumber(body.stage, 0, 4);
    const trait = body.trait;
    if (condition === null || xp === null || stage === null || !Number.isInteger(stage)) return null;
    if (typeof trait !== 'string' || (trait !== '' && !DEBUG_TRAITS.includes(trait))) return null;
    return { condition, xp: Math.floor(xp), stage: stage as PetStage, trait: trait === '' ? null : trait as PetTrait };
}

export function parseDebugActivity(value: unknown): string | null {
    return typeof value === 'string' && DEBUG_ACTIVITIES.includes(value) ? value : null;
}

/** Validates a GitHub events response. Null when any item is malformed. */
export function parseGithubEvents(body: unknown): GithubEvent[] | null {
    if (!Array.isArray(body)) return null;

    const events: GithubEvent[] = [];
    for (const item of body) {
        if (typeof item?.id !== 'string' || !item.id || typeof item.type !== 'string') return null;
        const createdAt = typeof item.created_at === 'string' ? Date.parse(item.created_at) / 1000 : NaN;
        if (!Number.isFinite(createdAt)) return null;

        const number = item.payload?.number ?? item.payload?.pull_request?.number;
        events.push({
            id: item.id,
            type: item.type,
            createdAt,
            repoName: typeof item.repo?.name === 'string' ? item.repo.name : null,
            action: typeof item.payload?.action === 'string' ? item.payload.action : null,
            prNumber: Number.isInteger(number) ? number : null,
            prMerged: item.payload?.pull_request?.merged === true,
        });
    }
    return events;
}
