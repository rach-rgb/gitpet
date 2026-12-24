import { env } from 'cloudflare:test';
import type { Pet } from '../src/shared/types';
import { encryptToken } from '../src/shared/utils';

export const NOW = Date.parse('2026-12-20T12:00:00Z') / 1000;
export const DAY = 86400;
export const TOKEN = 'gho_secret_test_token';

export async function resetDb(): Promise<void> {
    const tables = [
        'activity_log', 'notifications', 'processed_events', 'trait_tally',
        'hall_of_fame', 'sessions', 'oauth_states', 'pets', 'users',
    ];
    await env.DB.batch(tables.map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
}

export async function seedUser(id: string, options: { token?: string; githubId?: number } = {}): Promise<void> {
    const token = options.token ?? await encryptToken(TOKEN, env.TOKEN_ENCRYPTION_KEY);
    await env.DB.prepare(`
        INSERT INTO users (user_id, github_id, github_username, token_encrypted, created_at, last_active)
        VALUES (?, ?, ?, ?, ?, ?)
    `).bind(id, options.githubId ?? Math.floor(Math.random() * 1e9), `name-${id}`, token, NOW, NOW).run();
}

export async function seedPet(
    userId: string,
    options: { stage?: number; xp?: number; condition?: number; bornAt?: number; lastSyncedAt?: number | null } = {},
): Promise<string> {
    const petId = `pet-${userId}`;
    const bornAt = options.bornAt ?? NOW - 10 * DAY;
    await env.DB.prepare(`
        INSERT INTO pets (pet_id, user_id, name, stage, xp, hunger, born_at, created_at, updated_at, last_synced_at)
        VALUES (?, ?, 'Bit', ?, ?, ?, ?, ?, ?, ?)
    `).bind(
        petId, userId, options.stage ?? 0, options.xp ?? 0, options.condition ?? 100,
        bornAt, bornAt, bornAt, options.lastSyncedAt ?? null,
    ).run();
    return petId;
}

export function makePet(overrides: Partial<Pet> = {}): Pet {
    return {
        petId: 'p1', userId: 'u1', name: 'Bit', stage: 0, trait: null, condition: 100, xp: 0,
        streakCurrent: 0, streakLongest: 0, streakLastDate: null, isDormant: false, dormantSince: null,
        legendaryAchieved: false, legendaryAchievedAt: null, difficulty: 'normal', bornAt: NOW - 30 * DAY,
        hatchedAt: null, traitLockedAt: null, createdAt: NOW, updatedAt: NOW, ...overrides,
    };
}

/** A GitHub API event as the events endpoint returns it. */
export function apiEvent(id: string, type = 'PushEvent', payload: object = {}, at = NOW - 600) {
    return { id, type, created_at: new Date(at * 1000).toISOString(), repo: { name: 'o/r' }, payload };
}

export function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

export async function row<T = Record<string, any>>(sql: string, ...args: unknown[]): Promise<T> {
    return (await env.DB.prepare(sql).bind(...args).first<T>()) as T;
}
