import { Database } from '../shared/db';
import { decryptToken } from '../shared/utils';
import { Pet, Difficulty } from '../shared/types';
import { hasRepoScope } from '../auth/github';
import { checkEvolution } from './evolution';
import { PENALTY_THRESHOLD, REWARDS, STREAK_BONUS_EVERY, XP_MULTIPLIER } from './rewards';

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
            const events = await fetchEvents(
                user.github_username,
                accessToken,
                !!user.allow_private_repos,
                (eventId) => db.isEventProcessed(eventId, user.user_id)
            );

            // 3. Process events and calculate deltas
            let hungerBonus = 0;
            let happinessBonus = 0;
            let xpGain = 0;

            let soloScore = 0;
            let socialScore = 0;
            let qualityScore = 0;
            let diversityScore = 0;

            let xpMult: number = XP_MULTIPLIER[pet.difficulty] ?? 1.0;
            
            // Apply Hungry/Sad penalty to XP gain
            if (pet.hunger < PENALTY_THRESHOLD.hunger || pet.happiness < PENALTY_THRESHOLD.happiness) {
                xpMult *= 0.5;
            }

            const repoNames = new Set<string>();
            let addedStreakScore = 0;

            for (const event of events) {
                if (await db.isEventProcessed(event.id, user.user_id)) continue;
                
                // Ignore events that occurred before the pet was created
                const eventTime = new Date(event.created_at).getTime() / 1000;
                if (eventTime < pet.bornAt) {
                    await db.markEventProcessed(event.id, user.user_id);
                    continue;
                }

                let eHunger = 0;
                let eHappiness = 0;
                let eXp = 0;
                let soloE = 0, socialE = 0, qualityE = 0, diversityE = 0;

                if (event.type === 'PushEvent') {
                    const commits = event.payload.commits || [];
                    let hasTests = false;
                    let hasDescriptiveMsg = false;

                    for (const commit of commits) {
                        const msg = commit.message.toLowerCase();
                        if (msg.includes('test') || msg.includes('spec') || msg.includes('fix')) {
                            hasTests = true;
                        }
                        if (commit.message.length > 20) {
                            hasDescriptiveMsg = true;
                        }
                    }

                    eHunger = REWARDS.push.hunger;
                    eHappiness = REWARDS.push.happiness;
                    if (hasTests) {
                        eXp = (REWARDS.push.xp + REWARDS.pushQualityXp) * xpMult;
                        qualityE = 2.0;
                    } else {
                        eXp = REWARDS.push.xp * xpMult;
                        soloE = 1.0;
                    }

                    if (hasDescriptiveMsg) {
                        eHunger += REWARDS.pushDescriptive.hunger;
                        eXp += REWARDS.pushDescriptive.xp * xpMult;
                        qualityE += 0.5;
                    }

                    if (event.repo?.name) repoNames.add(event.repo.name);
                } else if (event.type === 'PullRequestEvent') {
                    const action = event.payload.action;
                    const merged = event.payload.pull_request?.merged;

                    if (action === 'opened') {
                        eHunger = REWARDS.prOpened.hunger;
                        eHappiness = REWARDS.prOpened.happiness;
                        eXp = REWARDS.prOpened.xp * xpMult;
                        socialE = 1.0;
                    } else if (action === 'closed' && merged) {
                        eHunger = REWARDS.prMerged.hunger;
                        eHappiness = REWARDS.prMerged.happiness;
                        eXp = REWARDS.prMerged.xp * xpMult;
                        socialE = 2.0;
                    }
                } else if (event.type === 'IssueCommentEvent' || event.type === 'PullRequestReviewCommentEvent' || event.type === 'PullRequestReviewEvent') {
                    const r = event.type === 'PullRequestReviewEvent' ? REWARDS.review : REWARDS.comment;
                    eHunger = r.hunger;
                    eHappiness = r.happiness;
                    eXp = r.xp * xpMult;
                    socialE = 1.5;
                } else if (event.type === 'CreateEvent' || event.type === 'ForkEvent') {
                    eHunger = REWARDS.createFork.hunger;
                    eHappiness = REWARDS.createFork.happiness;
                    eXp = REWARDS.createFork.xp * xpMult;
                    diversityE = 2.0;
                } else if (event.type === 'IssuesEvent' && event.payload.action === 'closed') {
                    eHappiness = REWARDS.issueClosed.happiness;
                    eXp = REWARDS.issueClosed.xp * xpMult;
                    diversityE = 1.5;
                }

                if (eHunger > 0 || eHappiness > 0 || eXp > 0) {
                    await db.logActivity({
                        userId: user.user_id,
                        petId: pet.petId,
                        eventType: event.type,
                        githubEventId: event.id,
                        repoName: event.repo?.name || null,
                        hungerDelta: eHunger,
                        happinessDelta: eHappiness,
                        xpDelta: Math.floor(eXp),
                        multiplier: xpMult,
                        scoredAt: eventTime,
                        logId: crypto.randomUUID(),
                        commitCount: null,
                        linesChanged: null,
                        notes: null
                    });

                    hungerBonus += eHunger;
                    happinessBonus += eHappiness;
                    xpGain += eXp;
                    soloScore += soloE;
                    socialScore += socialE;
                    qualityScore += qualityE;
                    diversityScore += diversityE;
                }

                await db.markEventProcessed(event.id, user.user_id);
            }

            if (repoNames.size >= 2) {
                hungerBonus += REWARDS.multiRepo.hunger;
                happinessBonus += REWARDS.multiRepo.happiness;
                xpGain += REWARDS.multiRepo.xp * xpMult;
                diversityScore += 1.0;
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
                    
                    // Accumulate streak score only on the first activity of a new day
                    addedStreakScore = newStreakCurrent * 0.5;
                    
                    if (newStreakCurrent > 0 && newStreakCurrent % STREAK_BONUS_EVERY === 0) {
                        hungerBonus += REWARDS.streak.hunger;
                        happinessBonus += REWARDS.streak.happiness;
                        xpGain += REWARDS.streak.xp * xpMult;
                        
                        await db.logActivity({
                            userId: user.user_id,
                            petId: pet.petId,
                            eventType: 'streak_bonus',
                            githubEventId: null,
                            repoName: null,
                            hungerDelta: REWARDS.streak.hunger,
                            happinessDelta: REWARDS.streak.happiness,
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
                    soloCommitScore: (currentTally?.soloCommitScore || 0) + soloScore,
                    socialScore: (currentTally?.socialScore || 0) + socialScore,
                    qualityScore: (currentTally?.qualityScore || 0) + qualityScore,
                    diversityScore: (currentTally?.diversityScore || 0) + diversityScore,
                    streakScore: (currentTally?.streakScore || 0) + addedStreakScore
                });
            }

            // 4. Calculate decay
            const hoursElapsed = (now - user.last_sync) / 3600;
            const hourlyDecayRate = getDifficultyHourlyDecay(pet.difficulty);
            const decay = hoursElapsed * hourlyDecayRate;

            const updatedHunger = Math.max(0, Math.min(100, pet.hunger + hungerBonus - decay));
            const updatedHappiness = Math.max(0, Math.min(100, pet.happiness + happinessBonus - decay));
            const shouldWake = xpGain > 0 && pet.isDormant;
            const shouldSleep = xpGain === 0 && updatedHunger <= 0 && updatedHappiness <= 0 && !pet.isDormant;

            const updatedStats: Partial<Pet> = {
                hunger: updatedHunger,
                happiness: updatedHappiness,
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

const EVENTS_PER_PAGE = 100;
// GitHub's events API exposes at most 300 events, i.e. 3 pages of 100.
const EVENTS_MAX_PAGES = 3;

/**
 * Fetches a user's recent events, newest first, following pagination.
 * Stops early once a page's oldest event was already processed, since
 * everything after it has been seen in a previous sync.
 */
async function fetchEvents(
    username: string,
    token: string,
    allowPrivate: boolean,
    isProcessed: (eventId: string) => Promise<boolean>
): Promise<any[]> {
    const base = allowPrivate
        ? `https://api.github.com/users/${username}/events`
        : `https://api.github.com/users/${username}/events/public`;
    const events: any[] = [];

    for (let page = 1; page <= EVENTS_MAX_PAGES; page++) {
        const response = await fetch(`${base}?per_page=${EVENTS_PER_PAGE}&page=${page}`, {
            headers: {
                'Authorization': `token ${token}`,
                'User-Agent': 'Petgotchi-Sync',
                'Accept': 'application/json',
            }
        });

        if (response.status === 401 || response.status === 403) {
            throw new Error(`GitHub AUTH_ERROR: ${response.status}`);
        }
        if (!response.ok) break;

        if (page === 1 && allowPrivate && !hasRepoScope(response.headers.get('x-oauth-scopes'))) {
            console.warn(`Token for ${username} lacks the "repo" scope; private events will be missing. Re-login with private access.`);
        }

        const batch = await response.json() as any[];
        events.push(...batch);

        if (batch.length < EVENTS_PER_PAGE) break;
        if (await isProcessed(String(batch[batch.length - 1].id))) break;
    }

    return events;
}

function getDifficultyHourlyDecay(difficulty: Difficulty): number {
    // Difficulty controls maintenance pressure; evolution thresholds control total growth time.
    // Current decay: easy 10 points / 7 days, normal 10 / 3 days, hard 10 / 2 days.
    // 사용자 요청사항 반영: 난이도 하락 (스탯 10점 감소 기준)
    // - 쉬움: 7일(168시간)마다 스탯 감소
    // - 보통: 3일(72시간)마다 스탯 감소
    // - 어려움: 1일(24시간)마다 스탯 감소
    switch (difficulty) {
        case 'easy': return 10 / 168;
        case 'normal': return 10 / 72;
        case 'hard': return 10 / 48;
        default: return 10 / 72;
    }
}
