import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import { AppError, describeError, errorHandler } from '../src/shared/errors';
import { createLogger, LogFields } from '../src/shared/logger';
import {
    parseDebugActivity, parseDebugStats, parseDifficulty, parseFlag, parseGithubEvents,
    parseLocale, parsePetId, parsePetName, parseUsername,
} from '../src/shared/validation';

describe('logger (NFR-02, NFR-09)', () => {
    it('writes one JSON line with only the allowed fields', () => {
        const lines: string[] = [];
        const logger = createLogger('run-1', (_, line) => lines.push(line));

        logger.error('pet sync failed', { userId: 'u1', token: 'secret', username: 'octocat' } as LogFields);
        logger.audit('pet_created', 'u1');

        expect(JSON.parse(lines[0])).toMatchObject({ level: 'error', runId: 'run-1', msg: 'pet sync failed', userId: 'u1' });
        expect(JSON.parse(lines[0]).time).toBeTruthy();
        expect(lines[0]).not.toContain('secret');
        expect(lines[0]).not.toContain('octocat');
        expect(JSON.parse(lines[1])).toMatchObject({ msg: 'audit', action: 'pet_created', userId: 'u1' });
    });
});

describe('errors (NFR-06)', () => {
    it('keeps the raw message out of the description', () => {
        expect(describeError(new Error('https://api.github.com/users/octocat'))).toEqual({
            errorCode: 'UNKNOWN', errorName: 'Error',
        });
        expect(describeError(new Error('D1_ERROR: no such table'))).toMatchObject({ errorCode: 'DB_ERROR' });
        expect(describeError(new AppError('GH_LIMIT', 429))).toMatchObject({ errorCode: 'GH_LIMIT', status: 429 });
    });

    it('answers with a generic 500', async () => {
        const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const app = new Hono();
        app.onError(errorHandler);
        app.get('/', () => { throw new Error('internal detail'); });

        const response = await app.request('/');

        expect(response.status).toBe(500);
        expect(await response.json()).toEqual({ error: 'Internal Server Error' });
        expect(String(spy.mock.calls[0][0])).not.toContain('internal detail');
        spy.mockRestore();
    });
});

describe('validation (NFR-04)', () => {
    it('accepts valid values and rejects the rest', () => {
        expect(parsePetName('  Bit   Byte ')).toBe('Bit Byte');
        expect(parsePetName('x'.repeat(21))).toBeNull();
        expect(parsePetName('   ')).toBeNull();
        expect(parseDifficulty('hard')).toBe('hard');
        expect(parseDifficulty('extreme')).toBeNull();
        expect(parseLocale('ko')).toBe('ko');
        expect(parseLocale('fr')).toBeNull();
        expect(parseUsername('octo-cat')).toBe('octo-cat');
        expect(parseUsername('a/b')).toBeNull();
        expect(parseUsername('demo_user')).toBe('demo_user');
        expect(parsePetId('mock-pet-456')).toBe('mock-pet-456');
        expect(parsePetId("1' OR '1")).toBeNull();
        expect(parseFlag('false')).toBe(false);
        expect(parseFlag('')).toBeNull();
        expect(parseDebugStats({ condition: '50', xp: '10', stage: '2', trait: '' }))
            .toEqual({ condition: 50, xp: 10, stage: 2, trait: null });
        expect(parseDebugStats({ condition: '50', xp: '10', stage: '2.5', trait: '' })).toBeNull();
        expect(parseDebugActivity('PUSH')).toBe('PUSH');
        expect(parseDebugActivity(undefined)).toBeNull();
    });

    it('rejects a malformed events response', () => {
        expect(parseGithubEvents({ message: 'no' })).toBeNull();
        expect(parseGithubEvents([{ id: '1', type: 'PushEvent', created_at: 'soon' }])).toBeNull();
        expect(parseGithubEvents([{ type: 'PushEvent', created_at: '2026-01-01T00:00:00Z' }])).toBeNull();
    });
});
