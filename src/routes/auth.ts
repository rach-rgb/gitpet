import { Context, Hono } from 'hono';
import { setCookie, getCookie, deleteCookie } from 'hono/cookie';
import { Database } from '../shared/db';
import { createPkce, GithubAuth } from '../auth/github';
import { encryptToken, signSession } from '../shared/utils';
import { rateLimit } from '../middleware/rateLimit';
import { Bindings } from '../types';
import { escapeHtml, requireSameOrigin } from '../shared/security';
import { describeError } from '../shared/errors';
import { createLogger } from '../shared/logger';
import { renderLayout } from '../shared/style';
import { getT } from '../shared/i18n';

export const authRouter = new Hono<{ Bindings: Bindings }>({ strict: false });

// __Host- cookies cannot be planted by another subdomain.
const STATE_COOKIE = '__Host-oauth_state';
const VERIFIER_COOKIE = '__Host-oauth_verifier';
const LOGIN_COOKIE = { httpOnly: true, secure: true, sameSite: 'Lax', path: '/' } as const;
const SESSION_SEC = 60 * 60 * 24 * 30;
const MAX_PARAM_LENGTH = 512;

authRouter.use('/login', rateLimit('login'));
authRouter.use('/logout', requireSameOrigin);

authRouter.get('/login', async (c) => {
    const allowPrivate = c.req.query('private') === 'true';
    const auth = new GithubAuth(c.env.GITHUB_CLIENT_ID, c.env.GITHUB_CLIENT_SECRET);
    const state = crypto.randomUUID();
    const { verifier, challenge } = await createPkce();

    await new Database(c.env.DB).storeOAuthState(state);
    setCookie(c, STATE_COOKIE, state, { ...LOGIN_COOKIE, maxAge: 600 });
    setCookie(c, VERIFIER_COOKIE, verifier, { ...LOGIN_COOKIE, maxAge: 600 });

    return c.redirect(auth.getAuthUrl(state, challenge, allowPrivate));
});

function loginFailed(c: Context<{ Bindings: Bindings }>, status: 400 | 403 | 502) {
    createLogger(crypto.randomUUID()).audit('login_failed', null);

    const lang = getCookie(c, 'lang') ?? c.req.header('Accept-Language')?.slice(0, 2);
    const locale = lang === 'ko' ? 'ko' : 'en';
    const t = getT(locale);
    return c.html(renderLayout(t('login_failed_title'), `
        <section class="card">
            <h1>${escapeHtml(t('login_failed_title'))}</h1>
            <p>${escapeHtml(t('login_failed_body'))}</p>
            <a href="/auth/login" class="btn" data-testid="login-failed-retry-link">${escapeHtml(t('login_failed_retry'))}</a>
        </section>`, undefined, locale), status);
}

authRouter.get('/callback', async (c) => {
    const code = c.req.query('code');
    const state = c.req.query('state');
    const cookieState = getCookie(c, STATE_COOKIE);
    const verifier = getCookie(c, VERIFIER_COOKIE);

    deleteCookie(c, STATE_COOKIE, LOGIN_COOKIE);
    deleteCookie(c, VERIFIER_COOKIE, LOGIN_COOKIE);

    if (!code || !state || code.length > MAX_PARAM_LENGTH || state.length > MAX_PARAM_LENGTH) {
        return loginFailed(c, 400);
    }
    // Compare with this browser first, so a foreign link cannot consume a stored state.
    if (!verifier || cookieState !== state) return loginFailed(c, 403);

    const db = new Database(c.env.DB);
    if (!await db.consumeOAuthState(state)) return loginFailed(c, 403);

    try {
        const auth = new GithubAuth(c.env.GITHUB_CLIENT_ID, c.env.GITHUB_CLIENT_SECRET);
        const { accessToken, scopes } = await auth.exchangeCodeForToken(code, verifier);
        const githubUser = await auth.fetchUserData(accessToken);

        const allowPrivate = scopes.includes('repo');
        const before = await db.fetchUserByGithubId(githubUser.id);
        const user = await db.upsertUser({
            githubId: githubUser.id,
            githubUsername: githubUser.login,
            tokenEncrypted: await encryptToken(accessToken, c.env.TOKEN_ENCRYPTION_KEY),
            allowPrivateRepos: allowPrivate,
        });

        const sessionId = await signSession(user.userId, c.env.SESSION_SIGNING_KEY);
        await db.createSession(user.userId, sessionId, Math.floor(Date.now() / 1000) + SESSION_SEC);
        setCookie(c, 'session', sessionId, { ...LOGIN_COOKIE, maxAge: SESSION_SEC });
        createLogger(crypto.randomUUID()).audit('login_success', user.userId);

        const pet = await db.fetchPet(user.userId);
        const turnedOn = allowPrivate && !before?.allowPrivateRepos;
        if (turnedOn) createLogger(crypto.randomUUID()).audit('private_enabled', user.userId);
        return c.redirect(pet ? `/dashboard${turnedOn ? '?notice=private_on' : ''}` : '/onboarding');
    } catch (error) {
        createLogger(crypto.randomUUID()).error('oauth exchange failed', describeError(error));
        return loginFailed(c, 502);
    }
});

authRouter.post('/logout', async (c) => {
    const sessionCookie = getCookie(c, 'session');
    if (sessionCookie) {
        const db = new Database(c.env.DB);
        await db.deleteSession(sessionCookie);
    }
    deleteCookie(c, 'session', { path: '/' });
    return c.redirect('/?notice=logged_out');
});
