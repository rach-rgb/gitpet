/**
 * Strict input validation: each function returns null for anything invalid.
 * Routes adopt the form-input validators in unit-3-web-security.
 */
import type { Locale } from './i18n';
import type { Difficulty } from './types';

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

/** GitHub login: letters, digits and hyphens, at most 39 characters. */
export function parseUsername(value: unknown): string | null {
    return typeof value === 'string' && /^[A-Za-z0-9-]{1,39}$/.test(value) ? value : null;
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
