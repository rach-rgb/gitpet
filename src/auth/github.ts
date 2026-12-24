/**
 * GitHub OAuth helper class for handling OAuth flows.
 * Adheres to .agent/clean-code.md naming conventions.
 */
import { AppError } from '../shared/errors';

const TIMEOUT_MS = 10_000;

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export interface GithubToken {
    accessToken: string;
    /** Scopes GitHub actually granted, which may differ from those requested. */
    scopes: string[];
}

export class GithubAuth {
    constructor(
        private clientId: string,
        private clientSecret: string,
        private fetcher: Fetcher = (url, init) => fetch(url, init),
        private timeoutMs: number = TIMEOUT_MS,
    ) {}

    getAuthUrl(state: string, codeChallenge: string, allowPrivate: boolean): string {
        const params = new URLSearchParams({
            client_id: this.clientId,
            state,
            scope: allowPrivate ? 'read:user repo' : 'read:user',
            code_challenge: codeChallenge,
            code_challenge_method: 'S256',
        });
        return `https://github.com/login/oauth/authorize?${params}`;
    }

    /** Exchanges an OAuth code for an access token. */
    async exchangeCodeForToken(code: string, codeVerifier: string): Promise<GithubToken> {
        const response = await this.request('https://github.com/login/oauth/access_token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            body: JSON.stringify({
                client_id: this.clientId,
                client_secret: this.clientSecret,
                code,
                code_verifier: codeVerifier,
            }),
        });

        const data = await response.json().catch(() => null) as { access_token?: string; scope?: string } | null;
        if (!data?.access_token) throw new AppError('GH_AUTH', response.status);

        return { accessToken: data.access_token, scopes: (data.scope ?? '').split(/[, ]+/).filter(Boolean) };
    }

    /** Fetches the user data from GitHub using an access token. */
    async fetchUserData(accessToken: string): Promise<{ id: number; login: string }> {
        const response = await this.request('https://api.github.com/user', {
            headers: {
                'Authorization': `token ${accessToken}`,
                'User-Agent': 'Petgotchi-Worker',
                'Accept': 'application/json',
            },
        });
        if (!response.ok) throw new AppError('GH_HTTP', response.status);

        const data = await response.json().catch(() => null) as { id?: unknown; login?: unknown } | null;
        if (typeof data?.id !== 'number' || typeof data.login !== 'string') throw new AppError('GH_FORMAT');
        return { id: data.id, login: data.login };
    }

    /**
     * Deletes the user's grant, which invalidates every token of this app for them.
     * True when the grant is gone (204) or the token is already invalid (422).
     */
    async revokeGrant(accessToken: string): Promise<boolean> {
        try {
            const response = await this.request(`https://api.github.com/applications/${this.clientId}/grant`, {
                method: 'DELETE',
                headers: {
                    'Authorization': `Basic ${btoa(`${this.clientId}:${this.clientSecret}`)}`,
                    'User-Agent': 'Petgotchi-Worker',
                    'Accept': 'application/vnd.github+json',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ access_token: accessToken }),
            });
            return response.status === 204 || response.status === 422;
        } catch {
            return false;
        }
    }

    private async request(url: string, init: RequestInit): Promise<Response> {
        try {
            return await this.fetcher(url, { ...init, signal: AbortSignal.timeout(this.timeoutMs) });
        } catch (error) {
            const name = (error as Error)?.name;
            throw new AppError(name === 'TimeoutError' || name === 'AbortError' ? 'GH_TIMEOUT' : 'GH_HTTP');
        }
    }
}

function base64Url(bytes: Uint8Array): string {
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function pkceChallenge(verifier: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    return base64Url(new Uint8Array(digest));
}

export async function createPkce(): Promise<{ verifier: string; challenge: string }> {
    const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
    return { verifier, challenge: await pkceChallenge(verifier) };
}
