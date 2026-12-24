/**
 * Rate limits for login and the public card. Every request is counted in this
 * instance's memory and then by the Workers Rate Limiting binding (approximate,
 * per location). Either may refuse: the binding was observed to allow everything
 * on the deployed Worker, so it cannot be the only limit.
 */
import { Context, MiddlewareHandler } from 'hono';
import { createLogger } from '../shared/logger';
import { Bindings } from '../types';

export type LimitKind = 'login' | 'card';

const PERIOD_SEC = 60;
const RULES = {
    // When the limiter itself fails: refuse logins, keep serving cards.
    login: { limit: 5, binding: 'LOGIN_LIMITER', allowOnError: false, key: clientIp },
    card: { limit: 60, binding: 'CARD_LIMITER', allowOnError: true, key: cardUsername },
} as const;

const memory = new Map<string, { count: number; resetAt: number }>();
let nextSweep = 0;
let warnedMissing = false;

function clientIp(c: Context): string {
    return c.req.header('CF-Connecting-IP') || 'unknown';
}

function cardUsername(c: Context): string {
    return (c.req.param('username') ?? '').toLowerCase().slice(0, 39);
}

function memoryLimit(key: string, limit: number, now: number): boolean {
    if (now >= nextSweep) {
        for (const [k, entry] of memory) {
            if (entry.resetAt <= now) memory.delete(k);
        }
        nextSweep = now + PERIOD_SEC * 1000;
    }

    let entry = memory.get(key);
    if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + PERIOD_SEC * 1000 };
        memory.set(key, entry);
    }
    entry.count += 1;
    return entry.count <= limit;
}

/** Tests share one instance, so they start each case with empty counters. */
export function resetMemoryLimits(): void {
    memory.clear();
    nextSweep = 0;
}

export async function isAllowed(env: Partial<Bindings>, kind: LimitKind, key: string): Promise<boolean> {
    const rule = RULES[kind];
    const binding = env[rule.binding];
    const logger = createLogger(crypto.randomUUID());

    if (!memoryLimit(`${kind}:${key}`, rule.limit, Date.now())) return false;

    if (!binding) {
        if (!warnedMissing) {
            warnedMissing = true;
            logger.warn('rate limit binding missing, using memory', { action: kind });
        }
        return true;
    }

    try {
        return (await binding.limit({ key: `${kind}:${key}` })).success;
    } catch {
        logger.error('rate limiter failed', { action: kind });
        return rule.allowOnError;
    }
}

export function rateLimit(kind: LimitKind): MiddlewareHandler<{ Bindings: Bindings }> {
    return async (c, next) => {
        if (await isAllowed(c.env, kind, RULES[kind].key(c))) return next();

        createLogger(crypto.randomUUID()).audit('rate_limited', null);
        return c.text('Too many requests. Please try again in a minute.', 429, {
            'Retry-After': String(PERIOD_SEC),
            'Cache-Control': 'no-store',
        });
    };
}
