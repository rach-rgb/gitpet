import { Context, MiddlewareHandler } from 'hono';
import { Database } from '../shared/db';
import { verifySession } from '../shared/utils';
import { createLogger } from '../shared/logger';
import { getCookie } from 'hono/cookie';
import type { User } from '../shared/types';
import { Bindings } from '../types';

declare module 'hono' {
    interface ContextVariableMap {
        user: User;
    }
}

/** Every path not listed here requires a session. `/debug` has its own gate. */
export function isPublicPath(path: string): boolean {
    const p = path.length > 1 ? path.replace(/\/+$/, '') : path;
    return p === '/' || p === '/guide' || p === '/api/locale' || p === '/debug'
        || p.startsWith('/auth/') || p.startsWith('/api/card/') || p.startsWith('/debug/')
        || p.startsWith('/assets/');
}

/** Deny by default, so that a new route is protected without extra code. */
export const sessionGuard: MiddlewareHandler<{ Bindings: Bindings }> = async (c, next) => {
    if (isPublicPath(c.req.path)) return next();

    const user = await getAuthUser(c, new Database(c.env.DB));
    if (!user) {
        createLogger(crypto.randomUUID()).audit('access_denied', null);
        // Only page navigations go to login. A redirected favicon or image would start
        // a login: it would use up the login limit and replace the state cookie.
        const destination = c.req.header('Sec-Fetch-Dest');
        if (destination && destination !== 'document') return c.text('Unauthorized', 401);
        return c.redirect('/auth/login');
    }
    c.set('user', user);
    return next();
};

/**
 * Helper to get the authenticated user for layout rendering.
 */
export async function getAuthUser(c: Context<{ Bindings: Bindings }>, db: Database) {
    const verified = c.get('user');
    if (verified) return verified;

    const sessionCookie = getCookie(c, 'session');
    if (!sessionCookie) return null;

    const userId = await verifySession(sessionCookie, c.env.SESSION_SIGNING_KEY);
    if (!userId) return null;

    // Verify session existence in DB
    const isSessionValid = await db.verifySessionInDb(sessionCookie);
    if (!isSessionValid) return null;

    return await db.fetchUserByUserId(userId);
}
