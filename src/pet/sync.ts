import { Database } from '../shared/db';
import { decryptToken } from '../shared/utils';
import { Pet, Difficulty } from '../shared/types';
import { checkEvolution } from './evolution';
import {
    CONDITION_PENALTY_THRESHOLD, CONDITION_PER_ACTIVITY, REWARDS, Reward, STREAK_BONUS_EVERY, TraitAxis, XP_MULTIPLIER,
} from './rewards';

/**
 * Main synchronization and decay logic.
 * Adheres to .agent/clean-code.md conventions.
 */
export async function syncAndDecay(env: { DB: D1Database; TOKEN_ENCRYPTION_KEY: string }) {
    const db = new Database(env.DB);
    const now = Math.floor(Date.now() / 1000);

    // 1. Fetch users who haven't been synced in 30 minutes
    const users = await env.DB.prepare('SELECT * FROM users WHERE last_sync < ? LIMIT 50')
        .bind(now - 1800)
        .all();

    for (const user of users.results as any[]) {
        try {
            const pet = await db.fetchPet(user.user_id);
            if (!pet) continue;

            const accessToken = await decryptToken(user.token_encrypted, env.TOKEN_ENCRYPTION_KEY);

            // 2. Fetch events from GitHub
            const events = await fetchEvents(user.github_username, accessToken, !!user.allow_private_repos);

            // 3. Process events and calculate deltas
            let conditionBonus = 0;
            let xpGain = 0;
            const axisScore: Record<TraitAxis, number> = { coder: 0, collaborator: 0, explorer: 0 };

            let xpMult: number = XP_MULTIPLIER[pet.difficulty] ?? 1.0;

            // Low condition halves XP gain
            if (pet.condition < CONDITION_PENALTY_THRESHOLD) {
                xpMult *= 0.5;
            }

            for (const event of events) {
                if (await db.isEventProcessed(event.id, user.user_id)) continue;

                // Ignore events that occurred before the pet was created
                const eventTime = new Date(event.created_at).getTime() / 1000;
                if (eventTime < pet.bornAt) {
                    await db.markEventProcessed(event.id, user.user_id);
                    continue;
                }

                const reward = rewardForEvent(event);

                if (reward) {
                    const eXp = reward.xp * xpMult;
                    await db.logActivity({
                        userId: user.user_id,
                        petId: pet.petId,
                        eventType: event.type,
                        githubEventId: event.id,
                        repoName: event.repo?.name || null,
                        conditionDelta: CONDITION_PER_ACTIVITY,
                        xpDelta: Math.floor(eXp),
                        multiplier: xpMult,
                        scoredAt: eventTime,
                        logId: crypto.randomUUID(),
                        commitCount: null,
                        linesChanged: null,
                        notes: null
                    });

                    conditionBonus += CONDITION_PER_ACTIVITY;
                    xpGain += eXp;
                    axisScore[reward.axis] += 1;
                }

                await db.markEventProcessed(event.id, user.user_id);
            }

            // Streak Calculation
            let newStreakCurrent = pet.streakCurrent;
            let newStreakLongest = pet.streakLongest;
            let newStreakLastDate = pet.streakLastDate;

            if (xpGain > 0) {
                // If there was any activity scoring XP, evaluate streak
                const today = new Date(now * 1000).toISOString().split('T')[0];
                if (today !== pet.streakLastDate) {
                    const yesterdayDate = new Date((now - 86400) * 1000).toISOString().split('T')[0];
                    if (pet.streakLastDate === yesterdayDate) {
                        newStreakCurrent += 1;
                    } else {
                        newStreakCurrent = 1; // broken streak, reset to 1
                    }
                    newStreakLastDate = today;
                    if (newStreakCurrent > newStreakLongest) {
                        newStreakLongest = newStreakCurrent;
                    }
                    
                    if (newStreakCurrent > 0 && newStreakCurrent % STREAK_BONUS_EVERY === 0) {
                        xpGain += REWARDS.streak.xp * xpMult;
                        
                        await db.logActivity({
                            userId: user.user_id,
                            petId: pet.petId,
                            eventType: 'streak_bonus',
                            githubEventId: null,
                            repoName: null,
                            conditionDelta: 0,
                            xpDelta: Math.floor(REWARDS.streak.xp * xpMult),
                            multiplier: xpMult,
                            scoredAt: now,
                            logId: crypto.randomUUID(),
                            commitCount: null,
                            linesChanged: null,
                            notes: `5-day streak (${newStreakCurrent} days)`
                        });
                    }
                }
            } else {
                // Check if streak is broken by inactivity
                const today = new Date(now * 1000).toISOString().split('T')[0];
                const yesterdayDate = new Date((now - 86400) * 1000).toISOString().split('T')[0];
                if (pet.streakLastDate && pet.streakLastDate !== today && pet.streakLastDate !== yesterdayDate) {
                    newStreakCurrent = 0; // broken streak
                }
            }

            // Save trait scores
            const currentTally = await db.fetchTraitTally(user.user_id);
            if (!currentTally || !currentTally.isLocked) {
                await db.upsertTraitTally(user.user_id, {
                    soloCommitScore: (currentTally?.soloCommitScore || 0) + axisScore.coder,
                    socialScore: (currentTally?.socialScore || 0) + axisScore.collaborator,
                    qualityScore: currentTally?.qualityScore || 0,
                    diversityScore: (currentTally?.diversityScore || 0) + axisScore.explorer,
                    streakScore: currentTally?.streakScore || 0
                });
            }

            // 4. Calculate decay
            const hoursElapsed = (now - user.last_sync) / 3600;
            const hourlyDecayRate = getDifficultyHourlyDecay(pet.difficulty);
            const decay = hoursElapsed * hourlyDecayRate;

            const updatedCondition = Math.max(0, Math.min(100, pet.condition + conditionBonus - decay));
            const shouldWake = xpGain > 0 && pet.isDormant;
            const shouldSleep = xpGain === 0 && updatedCondition <= 0 && !pet.isDormant;

            const updatedStats: Partial<Pet> = {
                condition: updatedCondition,
                xp: pet.xp + xpGain,
                streakCurrent: newStreakCurrent,
                streakLongest: newStreakLongest,
                streakLastDate: newStreakLastDate
            };

            if (shouldWake) {
                updatedStats.isDormant = false;
                updatedStats.dormantSince = null;
            } else if (shouldSleep) {
                updatedStats.isDormant = true;
                updatedStats.dormantSince = now;
            }

            await db.updatePetStats(pet.petId, updatedStats);

            // 6. Check for evolution
            await checkEvolution(db, { ...pet, ...updatedStats });

            // 7. Update user last_sync
            await env.DB.prepare('UPDATE users SET last_sync = ? WHERE user_id = ?')
                .bind(now, user.user_id)
                .run();

        } catch (error) {
            console.error(`Sync failed for user ${user.github_username}:`, error);
            if ((error as Error).message.includes('AUTH_ERROR')) {
                // Potential placeholder for token invalidation logic
                console.warn(`User ${user.github_username} has invalid/revoked token.`);
            }
        }
    }
}

/** Maps a GitHub event to its reward, or null when the event earns nothing. */
export function rewardForEvent(event: any): Reward | null {
    switch (event.type) {
        case 'PushEvent': return REWARDS.push;
        case 'PullRequestEvent':
            if (event.payload.action === 'opened') return REWARDS.prOpened;
            if (event.payload.action === 'closed' && event.payload.pull_request?.merged) return REWARDS.prMerged;
            return null;
        case 'PullRequestReviewEvent': return REWARDS.review;
        case 'IssueCommentEvent':
        case 'PullRequestReviewCommentEvent': return REWARDS.comment;
        case 'CreateEvent':
        case 'ForkEvent': return REWARDS.createFork;
        case 'IssuesEvent': return event.payload.action === 'closed' ? REWARDS.issueClosed : null;
        default: return null;
    }
}

async function fetchEvents(username: string, token: string, allowPrivate: boolean): Promise<any[]> {
    const endpoint = allowPrivate
        ? `https://api.github.com/users/${username}/events`
        : `https://api.github.com/users/${username}/events/public`;
    const response = await fetch(endpoint, {
        headers: {
            'Authorization': `token ${token}`,
            'User-Agent': 'Petgotchi-Sync',
            'Accept': 'application/json',
        }
    });

    if (response.status === 401 || response.status === 403) {
        throw new Error(`GitHub AUTH_ERROR: ${response.status}`);
    }

    if (!response.ok) return [];
    return await response.json() as any[];
}

function getDifficultyHourlyDecay(difficulty: Difficulty): number {
    // Difficulty controls maintenance pressure; evolution thresholds control total growth time.
    // Current decay: easy 10 points / 7 days, normal 10 / 3 days, hard 10 / 2 days.
    switch (difficulty) {
        case 'easy': return 10 / 168;
        case 'normal': return 10 / 72;
        case 'hard': return 10 / 48;
        default: return 10 / 72;
    }
}
