import { fetchEvents, Fetcher } from '../github/events';
import { Database, SyncTarget } from '../shared/db';
import { AppError, describeError } from '../shared/errors';
import { createLogger, Logger } from '../shared/logger';
import type { Pet } from '../shared/types';
import { decryptToken } from '../shared/utils';
import { checkEvolution } from './evolution';
import { computeSync } from './scoring';

/** Workers Free allows 50 D1 queries per invocation: 4 per run + at most 5 per pet. */
export const MAX_PETS_PER_RUN = 8;
/** GitHub keeps events for 30 days, so older processed keys cannot come back. */
const KNOWN_KEY_WINDOW_SEC = 31 * 86400;

export interface SyncOptions {
    now?: number;
    fetcher?: Fetcher;
    timeoutMs?: number;
    logger?: Logger;
}

export interface SyncSummary {
    succeeded: number;
    failed: number;
}

/** One cron run: the pets attempted longest ago, one at a time, failures isolated. */
export async function syncAndDecay(
    env: { DB: D1Database; TOKEN_ENCRYPTION_KEY: string },
    options: SyncOptions = {},
): Promise<SyncSummary> {
    const started = Date.now();
    const now = options.now ?? Math.floor(started / 1000);
    const logger = options.logger ?? createLogger(crypto.randomUUID());
    const db = new Database(env.DB);

    const { targets, total } = await db.fetchSyncTargets(MAX_PETS_PER_RUN);
    if (targets.length > 0) await db.markSyncAttempt(targets.map((t) => t.userId), now);

    const summary: SyncSummary = { succeeded: 0, failed: 0 };
    for (const target of targets) {
        let updated: Pet;
        try {
            updated = await syncOne(db, env.TOKEN_ENCRYPTION_KEY, target, now, options);
            summary.succeeded += 1;
        } catch (error) {
            summary.failed += 1;
            logger.error('pet sync failed', { userId: target.userId, ...describeError(error) });
            continue;
        }

        // The sync is already saved; a failed evolution check is retried next run.
        // Reuses the saved values: another read here would break the query budget.
        try {
            await checkEvolution(db, updated);
        } catch (error) {
            logger.error('evolution check failed', { userId: target.userId, ...describeError(error) });
        }
    }

    logger.info('sync finished', { ...summary, totalTargets: total, durationMs: Date.now() - started });
    return summary;
}

async function syncOne(
    db: Database,
    encryptionKey: string,
    target: SyncTarget,
    now: number,
    options: SyncOptions,
): Promise<Pet> {
    const knownKeys = await db.findProcessed(target.userId, now - KNOWN_KEY_WINDOW_SEC);

    let token: string;
    try {
        token = await decryptToken(target.tokenEncrypted, encryptionKey);
    } catch {
        throw new AppError('TOKEN_DECRYPT');
    }

    const events = await fetchEvents({
        username: target.username,
        token,
        allowPrivate: target.allowPrivate,
        isDone: (event) => knownKeys.has(event.id) || event.createdAt < target.pet.bornAt,
        fetcher: options.fetcher,
        timeoutMs: options.timeoutMs,
    });

    const result = computeSync({
        pet: target.pet,
        lastSyncedAt: target.lastSyncedAt,
        events,
        knownKeys,
        now,
    });
    await db.applySync(result);
    return { ...target.pet, ...result.pet };
}
