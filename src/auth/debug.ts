import { Hono } from 'hono';
import { setCookie } from 'hono/cookie';
import { signSession } from '../shared/utils';
import { Database } from '../shared/db';
import { escapeHtml, requireSameOrigin } from '../shared/security';
import { parseDebugActivity, parseDebugStats } from '../shared/validation';
import { CONDITION_PER_ACTIVITY, REWARDS } from '../pet/rewards';

type Bindings = {
    DB: D1Database;
    SESSION_SIGNING_KEY: string;
};

const debugApp = new Hono<{ Bindings: Bindings }>({ strict: false });
debugApp.use('*', requireSameOrigin);

const MOCK_USER_ID = 'mock-user-123';
const MOCK_USERNAME = 'demo_user';

/**
 * Debug login action.
 */
debugApp.get('/login', async (c) => {
    const sessionId = await signSession(MOCK_USER_ID, c.env.SESSION_SIGNING_KEY);
    const db = new Database(c.env.DB);
    const expiresAt = Math.floor(Date.now() / 1000) + (60 * 60 * 24 * 30);
    await db.createSession(MOCK_USER_ID, sessionId, expiresAt);

    setCookie(c, 'session', sessionId, {
        httpOnly: true,
        secure: new URL(c.req.url).protocol === 'https:',
        sameSite: 'Lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 30,
    });

    return c.redirect('/dashboard');
});

/**
 * Update stats action.
 */
debugApp.post('/stats', async (c) => {
    const db = new Database(c.env.DB);
    const stats = parseDebugStats(await c.req.parseBody());
    if (!stats) return c.text('Invalid input', 400);

    const pet = await db.fetchPet(MOCK_USER_ID);
    if (!pet) return c.text('Pet not found', 404);

    await db.updatePetStats(pet.petId, stats);

    return c.redirect('/debug?msg=Stats updated');
});

/**
 * Simulate activity action.
 */
debugApp.post('/activity', async (c) => {
    const db = new Database(c.env.DB);
    const type = parseDebugActivity((await c.req.parseBody()).type);
    if (!type) return c.text('Invalid input', 400);

    const pet = await db.fetchPet(MOCK_USER_ID);
    if (!pet) return c.text('Pet not found', 404);

    const xpByType: Record<string, number> = {
        PUSH: REWARDS.push.xp, PR_OPEN: REWARDS.prOpened.xp, PR_MERGE: REWARDS.prMerged.xp, REVIEW: REWARDS.review.xp,
    };
    const xp = xpByType[type] ?? 0;
    const condition = xp > 0 ? CONDITION_PER_ACTIVITY : 0;

    await db.logActivity({
        userId: MOCK_USER_ID,
        petId: pet.petId,
        eventType: type,
        githubEventId: `debug-${Date.now()}`,
        repoName: 'debug/repo',
        conditionDelta: condition,
        xpDelta: xp,
        multiplier: 1.0,
        scoredAt: Math.floor(Date.now() / 1000),
        logId: crypto.randomUUID(),
        commitCount: null,
        linesChanged: null,
        notes: `Debug Simulation: ${type}`
    });

    await db.updatePetStats(pet.petId, {
        condition: Math.max(0, Math.min(100, pet.condition + condition)),
        xp: pet.xp + xp
    });

    return c.redirect(`/debug?msg=Activity simulated: ${type}`);
});

/**
 * Direct Card Rendering for Debug User.
 */
debugApp.get('/card', async (c) => {
    const db = new Database(c.env.DB);
    const pet = await db.fetchPet(MOCK_USER_ID);
    
    const { renderPetCard, renderPlaceholderCard } = await import('../card/renderer');
    
    if (!pet) return c.body(renderPlaceholderCard(), 200, { 'Content-Type': 'image/svg+xml' });

    return c.body(renderPetCard(pet), 200, {
        'Content-Type': 'image/svg+xml',
        'Cache-Control': 'no-cache',
    });
});

/**
 * Combined Debug Dashboard.
 */
debugApp.get('/', async (c) => {
    const db = new Database(c.env.DB);
    const pet = await db.fetchPet(MOCK_USER_ID);

    const { renderLayout } = await import('../shared/style');
    const { renderPetCard } = await import('../card/renderer');

    const msg = c.req.query('msg');
    const safeMsg = msg ? escapeHtml(msg) : '';

    const traits = ['lone_coder', 'collaborator', 'craftsman', 'architect', 'sprinter'];
    const stages = [2, 3, 4];

    const activityButton = (type: string, label: string) =>
        `<form action="/debug/activity" method="POST"><input type="hidden" name="type" value="${type}"/><button type="submit" class="btn" data-testid="debug-activity-${type.toLowerCase().replace('_', '-')}-button">${label}</button></form>`;

    let html = `
        <div class="debug">
            ${safeMsg ? `<div class="debug-msg">✅ ${safeMsg}</div>` : ''}

            <div class="debug-columns">
                <!-- Live Preview -->
                <div class="card debug-preview">
                    <h3>Live Card Preview</h3>
                    ${pet ? `
                        <img src="/debug/card?t=${Date.now()}" alt="" />
                        <p>Points to /debug/card</p>
                    ` : `
                        <div class="debug-empty">No pet found for mock user.</div>
                    `}
                </div>

                <!-- Control Panel -->
                <div class="card">
                    <h3 class="debug-panel-title">Control Panel</h3>

                    <section class="debug-section">
                        <h4>Simulate GitHub Activity</h4>
                        <div class="debug-actions">
                            ${activityButton('PUSH', 'Push (Commit)')}
                            ${activityButton('PR_OPEN', 'PR Opened')}
                            ${activityButton('PR_MERGE', 'PR Merged')}
                            ${activityButton('REVIEW', 'Code Review')}
                        </div>
                    </section>

                    <section>
                        <h4>Manual Stat Editor</h4>
                        <form action="/debug/stats" method="POST" class="debug-form">
                            <div class="debug-fields">
                                <div>
                                    <label>Condition (0-100)</label>
                                    <input type="number" name="condition" value="${pet?.condition ?? 100}" step="1" min="0" max="100" data-testid="debug-condition-input" />
                                </div>
                                <div>
                                    <label>XP</label>
                                    <input type="number" name="xp" value="${pet?.xp || 0}" step="10" data-testid="debug-xp-input" />
                                </div>
                            </div>
                            <div class="debug-fields">
                                <div>
                                    <label>Stage (0-4)</label>
                                    <select name="stage" data-testid="debug-stage-select">
                                        ${[0, 1, 2, 3, 4].map(s => `<option value="${s}" ${pet?.stage === s ? 'selected' : ''}>Stage ${s}</option>`).join('')}
                                    </select>
                                </div>
                                <div>
                                    <label>Trait</label>
                                    <select name="trait" data-testid="debug-trait-select">
                                        <option value="">None (Youngling)</option>
                                        ${traits.map(t => `<option value="${t}" ${pet?.trait === t ? 'selected' : ''}>${t.toUpperCase()}</option>`).join('')}
                                    </select>
                                </div>
                            </div>
                            <button type="submit" class="btn debug-submit" data-testid="debug-stats-submit-button">Update Pet Stats</button>
                        </form>
                    </section>
                </div>
            </div>
        </div>
    `;

    return c.html(renderLayout('Debug Dashboard', html));
});

export { debugApp };
