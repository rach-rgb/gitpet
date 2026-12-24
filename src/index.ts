import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { Database } from './shared/db';
import { syncAndDecay } from './pet/sync';
import { Bindings } from './types';

// Routers
import { authRouter } from './routes/auth';
import { apiRouter } from './routes/api';
import { viewsRouter } from './routes/views';
import { assetsRouter } from './routes/assets';
import { debugApp } from './auth/debug';
import { securityHeaders } from './shared/security';
import { sessionGuard } from './middleware/auth';
import { describeError, errorHandler } from './shared/errors';
import { createLogger } from './shared/logger';

const app = new Hono<{ Bindings: Bindings }>({ strict: false });

app.onError(errorHandler);
app.use('*', securityHeaders);
app.use('*', bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.text('Payload Too Large', 413) }));

// Security middleware for debug routes
app.use('/debug/*', async (c, next) => {
    if (c.env.ENABLE_DEBUG_LOGIN !== 'true') {
        return c.text('Debug mode is disabled', 403);
    }
    await next();
});

app.use('*', sessionGuard);

// Mount routers
app.route('/assets', assetsRouter);
app.route('/debug', debugApp);
app.route('/auth', authRouter);
app.route('/api', apiRouter);
app.route('/', viewsRouter);


/** Runs the cron tasks independently and logs each failure. */
export async function runScheduled(env: Bindings): Promise<void> {
    const logger = createLogger(crypto.randomUUID());
    const db = new Database(env.DB);
    const tasks: Array<[string, Promise<unknown>]> = [
        ['sync', syncAndDecay(env, { logger })],
        ['oauth state cleanup', db.cleanupOAuthStates()],
        ['session cleanup', db.cleanupExpiredSessions()],
    ];
    const results = await Promise.allSettled(tasks.map(([, task]) => task));
    results.forEach((result, i) => {
        if (result.status === 'rejected') {
            logger.error(`${tasks[i][0]} failed`, describeError(result.reason));
        }
    });
}

export default {
    fetch: (request: Request, env: Bindings, ctx: ExecutionContext) => app.fetch(request, env, ctx),
    async scheduled(event: any, env: Bindings, ctx: any) {
        ctx.waitUntil(runScheduled(env));
    },
};
