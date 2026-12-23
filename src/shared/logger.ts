/**
 * One JSON line per log entry. Only the fields listed here are ever written,
 * so tokens, usernames, emails and raw error messages cannot leak through.
 */
const ALLOWED_FIELDS = [
    'userId', 'errorCode', 'status', 'errorName',
    'succeeded', 'failed', 'totalTargets', 'durationMs', 'action',
] as const;

export type LogLevel = 'info' | 'warn' | 'error';

export interface LogFields {
    /** Internal user ID only. */
    userId?: string | null;
    errorCode?: string;
    status?: number;
    errorName?: string;
    succeeded?: number;
    failed?: number;
    totalTargets?: number;
    durationMs?: number;
    action?: string;
}

export interface Logger {
    info(msg: string, fields?: LogFields): void;
    warn(msg: string, fields?: LogFields): void;
    error(msg: string, fields?: LogFields): void;
    /** Records a data change or an authentication failure. */
    audit(action: string, userId: string | null): void;
}

type Sink = (level: LogLevel, line: string) => void;

const consoleSink: Sink = (level, line) => {
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
};

export function createLogger(runId: string, sink: Sink = consoleSink): Logger {
    const write = (level: LogLevel, msg: string, fields: LogFields = {}) => {
        const entry: Record<string, unknown> = { time: new Date().toISOString(), level, runId, msg };
        for (const key of ALLOWED_FIELDS) {
            if (fields[key] !== undefined) entry[key] = fields[key];
        }
        sink(level, JSON.stringify(entry));
    };

    return {
        info: (msg, fields) => write('info', msg, fields),
        warn: (msg, fields) => write('warn', msg, fields),
        error: (msg, fields) => write('error', msg, fields),
        audit: (action, userId) => write('info', 'audit', { action, userId }),
    };
}
