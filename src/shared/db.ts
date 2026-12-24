import { D1Database } from '@cloudflare/workers-types';
import { User, Pet, PetStage, PetTrait, TraitTally, ActivityLog, HallOfFameEntry } from './types';
import type { SyncResult } from '../pet/scoring';

/**
 * Helper to map DB snake_case columns to camelCase TS interfaces.
 */
function mapUser(row: any): User {
    return {
        userId: row.user_id,
        githubId: row.github_id,
        githubUsername: row.github_username,
        tokenEncrypted: row.token_encrypted,
        createdAt: row.created_at,
        lastActive: row.last_active,
        lastSync: row.last_sync,
        allowPrivateRepos: !!row.allow_private_repos,
    };
}

function mapPet(row: any): Pet {
    return {
        petId: row.pet_id,
        userId: row.user_id,
        name: row.name,
        stage: row.stage,
        trait: row.trait,
        condition: row.hunger,
        xp: row.xp,
        streakCurrent: row.streak_current,
        streakLongest: row.streak_longest,
        streakLastDate: row.streak_last_date,
        isDormant: !!row.is_dormant,
        dormantSince: row.dormant_since,
        legendaryAchieved: !!row.legendary_achieved,
        legendaryAchievedAt: row.legendary_achieved_at,
        difficulty: row.difficulty,
        bornAt: row.born_at,
        hatchedAt: row.hatched_at,
        traitLockedAt: row.trait_locked_at,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
}

export interface SyncTarget {
    userId: string;
    username: string;
    tokenEncrypted: string;
    allowPrivate: boolean;
    pet: Pet;
    /** Last successful sync of this pet; null before the first one. */
    lastSyncedAt: number | null;
}

export interface EvolutionChange {
    pet: Pet;
    nextStage: PetStage;
    /** Set only when this evolution locks the trait. */
    trait: PetTrait | null;
    now: number;
}

export class Database {
    private db: D1Database;

    constructor(db: D1Database) {
        this.db = db;
    }

    async fetchUserByGithubId(githubId: number): Promise<User | null> {
        const row = await this.db.prepare('SELECT * FROM users WHERE github_id = ?').bind(githubId).first<any>();
        return row ? mapUser(row) : null;
    }

    async fetchUserByUserId(userId: string): Promise<User | null> {
        const row = await this.db.prepare('SELECT * FROM users WHERE user_id = ?').bind(userId).first<any>();
        return row ? mapUser(row) : null;
    }

    async upsertUser(user: any): Promise<User> {
        const now = Math.floor(Date.now() / 1000);
        const userId = user.userId || crypto.randomUUID();
        const allowPrivate = user.allowPrivateRepos ? 1 : 0;

        await this.db.prepare(`
            INSERT INTO users (user_id, github_id, github_username, token_encrypted, created_at, last_active, allow_private_repos)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(github_id) DO UPDATE SET
                github_username = excluded.github_username,
                token_encrypted = excluded.token_encrypted,
                last_active = excluded.last_active,
                allow_private_repos = excluded.allow_private_repos
        `).bind(userId, user.githubId, user.githubUsername, user.tokenEncrypted, now, now, allowPrivate)
            .run();

        return (await this.fetchUserByGithubId(user.githubId))!;
    }

    /** Forgets the GitHub grant: no token, no private tracking, no sessions. */
    async clearGrant(userId: string): Promise<void> {
        await this.db.batch([
            this.db.prepare("UPDATE users SET token_encrypted = '', allow_private_repos = 0 WHERE user_id = ?").bind(userId),
            this.db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
        ]);
    }


    async fetchPet(userId: string): Promise<Pet | null> {
        const row = await this.db.prepare('SELECT * FROM pets WHERE user_id = ?').bind(userId).first<any>();
        return row ? mapPet(row) : null;
    }

    async fetchPetById(petId: string): Promise<Pet | null> {
        const row = await this.db.prepare('SELECT * FROM pets WHERE pet_id = ?').bind(petId).first<any>();
        return row ? mapPet(row) : null;
    }

    /** Creates a pet and resets the trait tally left by an earlier pet. */
    async createPet(pet: any): Promise<Pet> {
        const now = Math.floor(Date.now() / 1000);
        const petId = crypto.randomUUID();
        await this.db.batch([
            this.db.prepare(`
                INSERT INTO pets (pet_id, user_id, name, difficulty, created_at, updated_at, born_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `).bind(petId, pet.userId, pet.name, pet.difficulty, now, now, now),
            this.db.prepare(`
                INSERT INTO trait_tally (
                    user_id, solo_commit_score, social_score, quality_score,
                    diversity_score, streak_score, tracking_until, is_locked
                ) VALUES (?, 0, 0, 0, 0, 0, ?, 0)
                ON CONFLICT(user_id) DO UPDATE SET
                    solo_commit_score = 0, social_score = 0, quality_score = 0,
                    diversity_score = 0, streak_score = 0,
                    tracking_until = excluded.tracking_until, is_locked = 0
            `).bind(pet.userId, now + 90 * 86400),
        ]);

        return (await this.fetchPetById(petId))!;
    }

    async updatePetStats(petId: string, stats: Partial<Pet>): Promise<void> {
        const mapping: Record<string, string> = {
            condition: 'hunger', xp: 'xp',
            stage: 'stage', trait: 'trait', streakCurrent: 'streak_current',
            streakLongest: 'streak_longest', isDormant: 'is_dormant',
            streakLastDate: 'streak_last_date', dormantSince: 'dormant_since',
            legendaryAchieved: 'legendary_achieved',
            legendaryAchievedAt: 'legendary_achieved_at',
            hatchedAt: 'hatched_at', traitLockedAt: 'trait_locked_at',
            updatedAt: 'updated_at'
        };

        const entries = Object.entries(stats).filter(([k]) => mapping[k]);
        if (entries.length === 0) return;

        const sets = entries.map(([k]) => `${mapping[k]} = ?`).join(', ');
        const values = entries.map(([, v]) => typeof v === 'boolean' ? (v ? 1 : 0) : v);

        await this.db.prepare(`UPDATE pets SET ${sets}, updated_at = ? WHERE pet_id = ?`)
            .bind(...values, Math.floor(Date.now() / 1000), petId)
            .run();
    }

    async deletePet(petId: string): Promise<void> {
        await this.db.prepare('DELETE FROM pets WHERE pet_id = ?').bind(petId).run();
    }

    async storeOAuthState(state: string): Promise<void> {
        const now = Math.floor(Date.now() / 1000);
        await this.db.prepare('INSERT INTO oauth_states (state, created_at) VALUES (?, ?)').bind(state, now).run();
    }

    /** Single use within 10 minutes: the delete is the check. */
    async consumeOAuthState(state: string): Promise<boolean> {
        const tenMinutesAgo = Math.floor(Date.now() / 1000) - 600;
        const result = await this.db.prepare('DELETE FROM oauth_states WHERE state = ? AND created_at >= ?')
            .bind(state, tenMinutesAgo)
            .run();
        return result.meta.changes === 1;
    }

    async fetchTraitTally(userId: string): Promise<TraitTally | null> {
        const row = await this.db.prepare('SELECT * FROM trait_tally WHERE user_id = ?').bind(userId).first<any>();
        if (!row) return null;
        return {
            userId: row.user_id,
            soloCommitScore: row.solo_commit_score,
            socialScore: row.social_score,
            qualityScore: row.quality_score,
            diversityScore: row.diversity_score,
            streakScore: row.streak_score,
            trackingUntil: row.tracking_until,
            isLocked: !!row.is_locked
        };
    }

    // --- Sync ---

    /** Users with a pet and a token, the longest-unattempted first. */
    async fetchSyncTargets(max: number): Promise<{ targets: SyncTarget[]; total: number }> {
        const result = await this.db.prepare(`
            SELECT p.*, u.github_username, u.token_encrypted, u.allow_private_repos,
                   COUNT(*) OVER () AS total_targets
            FROM users u JOIN pets p ON p.user_id = u.user_id
            WHERE u.token_encrypted != ''
            ORDER BY u.last_sync_attempt_at ASC, u.user_id ASC
            LIMIT ?
        `).bind(max).all<any>();

        return {
            total: result.results[0]?.total_targets ?? 0,
            targets: result.results.map((row) => ({
                userId: row.user_id,
                username: row.github_username,
                tokenEncrypted: row.token_encrypted,
                allowPrivate: !!row.allow_private_repos,
                pet: mapPet(row),
                lastSyncedAt: row.last_synced_at,
            })),
        };
    }

    async markSyncAttempt(userIds: string[], at: number): Promise<void> {
        const placeholders = userIds.map(() => '?').join(', ');
        await this.db.prepare(`UPDATE users SET last_sync_attempt_at = ? WHERE user_id IN (${placeholders})`)
            .bind(at, ...userIds)
            .run();
    }

    async findProcessed(userId: string, since: number): Promise<Set<string>> {
        const result = await this.db
            .prepare('SELECT event_id FROM processed_events WHERE user_id = ? AND processed_at >= ?')
            .bind(userId, since)
            .all<{ event_id: string }>();
        return new Set(result.results.map((row) => row.event_id));
    }

    /**
     * Saves one sync atomically. A key that already exists (concurrent run)
     * fails the whole batch, so rewards are never applied twice.
     */
    async applySync(result: SyncResult): Promise<void> {
        const { userId, petId, now, pet, traitDelta } = result;

        const statements = [
            ...result.processedKeys.map((key) => this.db
                .prepare('INSERT INTO processed_events (event_id, user_id, processed_at) VALUES (?, ?, ?)')
                .bind(key, userId, now)),
            ...result.activities.map((activity) => this.activityInsert(activity)),
        ];

        if (traitDelta.coder || traitDelta.collaborator || traitDelta.explorer) {
            statements.push(this.db.prepare(`
                INSERT INTO trait_tally (
                    user_id, solo_commit_score, social_score, quality_score,
                    diversity_score, streak_score, tracking_until, is_locked
                ) VALUES (?, ?, ?, 0, ?, 0, ?, 0)
                ON CONFLICT(user_id) DO UPDATE SET
                    solo_commit_score = solo_commit_score + excluded.solo_commit_score,
                    social_score = social_score + excluded.social_score,
                    diversity_score = diversity_score + excluded.diversity_score
                WHERE is_locked = 0
            `).bind(userId, traitDelta.coder, traitDelta.collaborator, traitDelta.explorer, now + 90 * 86400));
        }

        statements.push(
            this.db.prepare(`
                UPDATE pets SET hunger = ?, xp = ?, streak_current = ?, streak_longest = ?, streak_last_date = ?,
                    is_dormant = ?, dormant_since = ?, last_synced_at = ?, updated_at = ?
                WHERE pet_id = ?
            `).bind(
                pet.condition, pet.xp, pet.streakCurrent, pet.streakLongest, pet.streakLastDate,
                pet.isDormant ? 1 : 0, pet.dormantSince, now, now, petId,
            ),
            this.db.prepare('UPDATE users SET last_sync = ? WHERE user_id = ?').bind(now, userId),
        );

        await this.db.batch(statements);
    }

    async addToHallOfFame(hof: any): Promise<void> {
        const historyId = crypto.randomUUID();
        await this.db.prepare(`
            INSERT INTO hall_of_fame (history_id, user_id, pet_id, name, stage, trait, difficulty, xp, streak_longest, born_at, retired_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(historyId, hof.userId, hof.petId, hof.name, hof.stage, hof.trait, hof.difficulty, hof.xp, hof.streakLongest, hof.bornAt, hof.retiredAt)
            .run();
    }

    /** Retired pets of a user, latest retirement first. */
    async fetchHallOfFame(userId: string): Promise<HallOfFameEntry[]> {
        const result = await this.db
            .prepare('SELECT * FROM hall_of_fame WHERE user_id = ? ORDER BY retired_at DESC')
            .bind(userId)
            .all<any>();
        return (result.results || []).map((r) => ({
            petId: r.pet_id,
            name: r.name,
            stage: r.stage,
            trait: r.trait,
            difficulty: r.difficulty,
            xp: r.xp,
            streakLongest: r.streak_longest,
            bornAt: r.born_at,
            retiredAt: r.retired_at,
        }));
    }

    async fetchRecentActivity(userId: string, limit: number = 5): Promise<any[]> {
        const result = await this.db
            .prepare('SELECT * FROM activity_log WHERE user_id = ? ORDER BY scored_at DESC LIMIT ?')
            .bind(userId, limit)
            .all();
        return result.results || [];
    }

    async fetchActivitySince(userId: string, sinceDate: number): Promise<any[]> {
        const result = await this.db
            .prepare('SELECT * FROM activity_log WHERE user_id = ? AND scored_at >= ? ORDER BY scored_at DESC')
            .bind(userId, sinceDate)
            .all();
        return result.results || [];
    }

    /** All evolution records of a pet, oldest first. */
    async fetchEvolutions(petId: string): Promise<Array<{ log_id: string; notes: string | null; scored_at: number }>> {
        const result = await this.db
            .prepare(`SELECT log_id, notes, scored_at FROM activity_log WHERE pet_id = ? AND event_type = 'evolution' ORDER BY scored_at ASC`)
            .bind(petId)
            .all<{ log_id: string; notes: string | null; scored_at: number }>();
        return result.results || [];
    }

    async hasEvolvedToday(petId: string): Promise<boolean> {
        const result = await this.db.prepare(`
            SELECT scored_at FROM activity_log 
            WHERE pet_id = ? AND event_type = 'evolution' 
            ORDER BY scored_at DESC LIMIT 1
        `).bind(petId).first<any>();
        
        if (!result) return false;
        
        const today = new Date().toISOString().split('T')[0];
        const lastEvolutionDate = new Date(result.scored_at * 1000).toISOString().split('T')[0];
        return today === lastEvolutionDate;
    }

    async logActivity(activity: ActivityLog): Promise<void> {
        await this.activityInsert(activity).run();
    }

    private activityInsert(activity: ActivityLog) {
        return this.db.prepare(`
            INSERT INTO activity_log (
                log_id, user_id, pet_id, event_type, github_event_id, repo_name,
                hunger_delta, happiness_delta, xp_delta,
                multiplier, notes, scored_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
            activity.logId || crypto.randomUUID(),
            activity.userId,
            activity.petId,
            activity.eventType,
            activity.githubEventId,
            activity.repoName,
            activity.conditionDelta,
            0,
            activity.xpDelta,
            activity.multiplier,
            activity.notes,
            activity.scoredAt
        );
    }

    /** Stage change, trait lock, notification and history entry, all or nothing. */
    async applyEvolution({ pet, nextStage, trait, now }: EvolutionChange): Promise<void> {
        const statements = [
            this.db.prepare(`
                UPDATE pets SET stage = ?, updated_at = ?,
                    trait = COALESCE(?, trait),
                    trait_locked_at = CASE WHEN ? IS NULL THEN trait_locked_at ELSE ? END,
                    hatched_at = CASE WHEN ? = 1 THEN ? ELSE hatched_at END
                WHERE pet_id = ?
            `).bind(nextStage, now, trait, trait, now, nextStage, now, pet.petId),
            this.db.prepare('INSERT INTO notifications (notification_id, user_id, type, payload, created_at) VALUES (?, ?, ?, ?, ?)')
                .bind(
                    crypto.randomUUID(), pet.userId, 'evolution',
                    JSON.stringify({ petName: pet.name, oldStage: pet.stage, newStage: nextStage, trait: trait ?? undefined }),
                    now,
                ),
            this.activityInsert({
                logId: crypto.randomUUID(),
                userId: pet.userId,
                petId: pet.petId,
                eventType: 'evolution',
                githubEventId: null,
                repoName: null,
                conditionDelta: 0,
                xpDelta: 0,
                commitCount: null,
                linesChanged: null,
                multiplier: 1.0,
                notes: `Evolved to Stage ${nextStage}`,
                scoredAt: now,
            }),
        ];

        if (trait) {
            statements.push(this.db.prepare(`
                INSERT INTO trait_tally (user_id, tracking_until, is_locked) VALUES (?, ?, 1)
                ON CONFLICT(user_id) DO UPDATE SET is_locked = 1
            `).bind(pet.userId, now + 90 * 86400));
        }

        await this.db.batch(statements);
    }

    // --- Security & Session Management ---

    async createSession(userId: string, sessionId: string, expiresAt: number): Promise<void> {
        const now = Math.floor(Date.now() / 1000);
        await this.db.prepare('INSERT INTO sessions (session_id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
            .bind(sessionId, userId, now, expiresAt)
            .run();
    }

    async deleteSession(sessionId: string): Promise<void> {
        await this.db.prepare('DELETE FROM sessions WHERE session_id = ?').bind(sessionId).run();
    }

    async verifySessionInDb(sessionId: string): Promise<boolean> {
        const now = Math.floor(Date.now() / 1000);
        const result = await this.db.prepare('SELECT 1 FROM sessions WHERE session_id = ? AND expires_at > ?')
            .bind(sessionId, now)
            .first();
        return !!result;
    }

    async cleanupOAuthStates(): Promise<void> {
        const tenMinutesAgo = Math.floor(Date.now() / 1000) - 600;
        await this.db.prepare('DELETE FROM oauth_states WHERE created_at < ?').bind(tenMinutesAgo).run();
    }

    async cleanupExpiredSessions(): Promise<void> {
        const now = Math.floor(Date.now() / 1000);
        await this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now).run();
    }

    async deleteUser(userId: string): Promise<void> {
        // Explicitly delete from processed_events since it lacks ON DELETE CASCADE in schema
        await this.db.prepare('DELETE FROM processed_events WHERE user_id = ?').bind(userId).run();
        
        // Cascade deletes should handle other tables (pets, sessions, activity_log, etc.)
        await this.db.prepare('DELETE FROM users WHERE user_id = ?').bind(userId).run();
    }
}
