import { AppError } from '../shared/errors';
import { GithubEvent, parseGithubEvents } from '../shared/validation';

const PER_PAGE = 100;
const MAX_PAGES = 3; // GitHub serves at most 300 events
const TIMEOUT_MS = 10_000;

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export interface FetchEventsInput {
    username: string;
    token: string;
    allowPrivate: boolean;
    /** True for events that need no more work; a page made only of these ends paging. */
    isDone: (event: GithubEvent) => boolean;
    fetcher?: Fetcher;
    timeoutMs?: number;
}

/** Fetches recent events. Any failed page fails the whole call. */
export async function fetchEvents(input: FetchEventsInput): Promise<GithubEvent[]> {
    const { username, token, allowPrivate, isDone, timeoutMs = TIMEOUT_MS } = input;
    const fetcher: Fetcher = input.fetcher ?? ((url, init) => fetch(url, init));
    const base = `https://api.github.com/users/${encodeURIComponent(username)}/events${allowPrivate ? '' : '/public'}`;

    const events: GithubEvent[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
        const batch = await fetchPage(fetcher, `${base}?per_page=${PER_PAGE}&page=${page}`, token, timeoutMs);
        events.push(...batch);
        if (batch.length < PER_PAGE || batch.every(isDone)) break;
    }
    return events;
}

async function fetchPage(fetcher: Fetcher, url: string, token: string, timeoutMs: number): Promise<GithubEvent[]> {
    let body: unknown;
    try {
        const response = await fetcher(url, {
            headers: {
                'Authorization': `token ${token}`,
                'User-Agent': 'Petgotchi-Sync',
                'Accept': 'application/json',
            },
            signal: AbortSignal.timeout(timeoutMs),
        });

        if (response.status === 401) throw new AppError('GH_AUTH', 401);
        if (response.status === 403 || response.status === 429) throw new AppError('GH_LIMIT', response.status);
        if (!response.ok) throw new AppError('GH_HTTP', response.status);

        body = await response.json();
    } catch (error) {
        if (error instanceof AppError) throw error;
        const name = (error as Error)?.name;
        if (name === 'TimeoutError' || name === 'AbortError') throw new AppError('GH_TIMEOUT');
        if (error instanceof SyntaxError) throw new AppError('GH_FORMAT');
        throw new AppError('GH_HTTP');
    }

    const events = parseGithubEvents(body);
    if (!events) throw new AppError('GH_FORMAT');
    return events;
}
