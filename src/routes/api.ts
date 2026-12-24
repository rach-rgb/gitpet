import { Hono } from 'hono';
import { Database } from '../shared/db';
import { getAuthUser } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { GithubAuth } from '../auth/github';
import { decryptToken } from '../shared/utils';
import type { User } from '../shared/types';
import { renderPetCard, renderPlaceholderCard } from '../card/renderer';
import { deleteCookie } from 'hono/cookie';
import { Bindings } from '../types';
import {
    getSafeLocale,
    requireSameOrigin,
    safeRedirectPath,
    setLocaleCookie,
} from '../shared/security';
import { parseDifficulty, parseFlag, parseLocale, parsePetId, parsePetName, parseUsername } from '../shared/validation';
import { describeError } from '../shared/errors';
import { createLogger } from '../shared/logger';

export const apiRouter = new Hono<{ Bindings: Bindings }>({ strict: false });

apiRouter.use('*', requireSameOrigin);

/** True when GitHub no longer holds a grant that we could still use. */
async function revokeGrant(env: Bindings, user: User): Promise<boolean> {
    if (!user.tokenEncrypted) return true;
    try {
        const token = await decryptToken(user.tokenEncrypted, env.TOKEN_ENCRYPTION_KEY);
        return await new GithubAuth(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET).revokeGrant(token);
    } catch {
        return false;
    }
}

const audit = (action: string, userId: string) => createLogger(crypto.randomUUID()).audit(action, userId);

apiRouter.get('/card/:username', rateLimit('card'), async (c) => {
    const username = parseUsername(c.req.param('username'));
    const db = new Database(c.env.DB);
    const locale = parseLocale(c.req.query('lang')) ?? 'en';
    const themeParam = c.req.query('theme');
    const theme = themeParam === 'dark' || themeParam === 'auto' ? themeParam : 'light';
    // No GitHub login looks like this, so there is nothing to look up.
    if (!username) return c.body(renderPlaceholderCard(locale, theme), 200, { 'Content-Type': 'image/svg+xml' });

    const user = await c.env.DB.prepare('SELECT * FROM users WHERE github_username = ?')
        .bind(username)
        .first<any>();

    if (!user) return c.body(renderPlaceholderCard(locale, theme), 200, { 'Content-Type': 'image/svg+xml' });

    const pet = await db.fetchPet(user.user_id);
    if (!pet) return c.body(renderPlaceholderCard(locale, theme), 200, { 'Content-Type': 'image/svg+xml' });

    const origin = new URL(c.req.url).origin;
    const dashboardUrl = `${origin}/dashboard`;

    return c.body(renderPetCard(pet, dashboardUrl, locale, theme), 200, {
        'Content-Type': 'image/svg+xml',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=300',
    });
});

apiRouter.post('/user/settings', async (c) => {
    const db = new Database(c.env.DB);
    const user = await getAuthUser(c, db);
    if (!user) return c.redirect('/auth/login');

    const enablePrivate = parseFlag((await c.req.parseBody()).allowPrivateRepos);
    if (enablePrivate === null) return c.redirect('/dashboard?notice=err_input');

    if (enablePrivate) {
        return c.redirect('/auth/login?private=true');
    }

    // Turning private tracking off removes the grant, so the stored token is useless.
    if (!await revokeGrant(c.env, user)) {
        audit('grant_revoke_failed', user.userId);
        return c.redirect('/dashboard?notice=err_revoke');
    }
    await db.clearGrant(user.userId);
    audit('grant_revoked', user.userId);
    deleteCookie(c, 'session', { path: '/' });
    return c.redirect('/?notice=private_off_relogin');
});

apiRouter.post('/user/delete', async (c) => {
    const db = new Database(c.env.DB);
    const user = await getAuthUser(c, db);
    if (!user) return c.redirect('/auth/login');

    const { confirm } = await c.req.parseBody();
    const typed = typeof confirm === 'string' ? confirm.trim().toLowerCase() : '';
    if (typed !== user.githubUsername.toLowerCase()) {
        return c.redirect('/dashboard?notice=err_confirm');
    }

    // A failed revocation must not keep the account alive.
    audit(await revokeGrant(c.env, user) ? 'grant_revoked' : 'grant_revoke_failed', user.userId);
    await db.deleteUser(user.userId);
    audit('account_deleted', user.userId);
    deleteCookie(c, 'session', { path: '/' });
    return c.redirect('/?notice=account_deleted');
});

apiRouter.post('/pet/reset', async (c) => {
    const db = new Database(c.env.DB);
    const user = await getAuthUser(c, db);
    if (!user) return c.redirect('/auth/login');

    const { confirm } = await c.req.parseBody();
    if (confirm !== 'RESET') {
        return c.redirect('/dashboard?notice=err_confirm');
    }

    const pet = await db.fetchPet(user.userId);
    if (pet) {
        await db.deletePet(pet.petId);
        audit('pet_reset', user.userId);
    }

    return c.redirect('/onboarding?notice=pet_reset');
});

apiRouter.post('/pet', async (c) => {
    const db = new Database(c.env.DB);
    const user = await getAuthUser(c, db);
    if (!user) return c.redirect('/auth/login');

    const { name, difficulty = 'normal' } = await c.req.parseBody();
    if (typeof name !== 'string' || !name.trim()) return c.redirect('/onboarding?notice=err_name');

    const petName = parsePetName(name);
    const petDifficulty = parseDifficulty(difficulty);
    if (!petName || !petDifficulty) return c.redirect('/onboarding?notice=err_input');

    const existingPet = await db.fetchPet(user.userId);
    if (existingPet) return c.redirect('/dashboard');

    await db.createPet({
        userId: user.userId,
        name: petName,
        difficulty: petDifficulty,
    });
    audit('pet_created', user.userId);

    return c.redirect('/dashboard?notice=pet_created');
});

apiRouter.post('/pet/retire', async (c) => {
    const db = new Database(c.env.DB);
    const user = await getAuthUser(c, db);
    if (!user) return c.redirect('/auth/login');

    const petId = parsePetId(c.req.query('petId'));
    if (!petId) return c.json({ error: 'Invalid petId' }, 400);

    try {
        const pet = await db.fetchPetById(petId);
        if (!pet || pet.userId !== user.userId) {
            return c.json({ error: 'Pet not found' }, 404);
        }

        const { retirePet } = await import('../pet/prestige');
        await retirePet(db, petId);
        audit('pet_retired', user.userId);
        return c.redirect('/onboarding?notice=pet_retired');
    } catch (error) {
        createLogger(crypto.randomUUID()).error('retire failed', { userId: user.userId, ...describeError(error) });
        return c.redirect('/dashboard?notice=err_generic');
    }
});

apiRouter.get('/locale', (c) => {
    const lang = getSafeLocale(c.req.query('lang'));
    const referer = c.req.header('Referer') || '/';

    setLocaleCookie(c, lang);
    return c.redirect(safeRedirectPath(referer, c.req.url));
});
