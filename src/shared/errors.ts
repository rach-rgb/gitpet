import { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { createLogger, LogFields } from './logger';

export type ErrorCode =
    | 'GH_AUTH' | 'GH_LIMIT' | 'GH_HTTP' | 'GH_TIMEOUT' | 'GH_FORMAT'
    | 'TOKEN_DECRYPT' | 'DB_ERROR' | 'UNKNOWN';

export class AppError extends Error {
    constructor(readonly code: ErrorCode, readonly status?: number) {
        super(code);
        this.name = 'AppError';
    }
}

/** Reduces any thrown value to fields that are safe to log. */
export function describeError(error: unknown): LogFields {
    if (error instanceof AppError) {
        return { errorCode: error.code, status: error.status, errorName: error.name };
    }
    if (error instanceof Error) {
        const code: ErrorCode = error.message.includes('D1_') ? 'DB_ERROR' : 'UNKNOWN';
        return { errorCode: code, errorName: error.name };
    }
    return { errorCode: 'UNKNOWN' };
}

/** Global HTTP error handler: a generic response for the user, safe fields for the log. */
export function errorHandler(error: Error, c: Context): Response {
    if (error instanceof HTTPException) return error.getResponse();
    createLogger(crypto.randomUUID()).error('request failed', describeError(error));
    return c.json({ error: 'Internal Server Error' }, 500);
}
