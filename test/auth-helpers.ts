import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import worker from '../src/index';
import { Database } from '../src/shared/db';
import { signSession } from '../src/shared/utils';

export const ORIGIN = 'https://example.com';
export const allowAll = { limit: async () => ({ success: true }) };

export const testEnv = (overrides: Record<string, unknown> = {}) => ({
    ...env,
    GITHUB_CLIENT_ID: 'client-id',
    GITHUB_CLIENT_SECRET: 'client-secret',
    LOGIN_LIMITER: allowAll,
    CARD_LIMITER: allowAll,
    ...overrides,
}) as any;

export async function send(path: string, init: RequestInit = {}, overrides: Record<string, unknown> = {}) {
    const ctx = createExecutionContext();
    const response = await worker.fetch(new Request(`${ORIGIN}${path}`, init), testEnv(overrides), ctx);
    await waitOnExecutionContext(ctx);
    return response;
}

export async function sessionFor(userId: string): Promise<string> {
    const session = await signSession(userId, env.SESSION_SIGNING_KEY);
    await new Database(env.DB).createSession(userId, session, Math.floor(Date.now() / 1000) + 3600);
    return `session=${session}`;
}

export const form = (cookie: string, body: string): RequestInit => ({
    method: 'POST',
    headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
});
