import { Context, Next } from 'hono';
import { setCookie } from 'hono/cookie';
import { Bindings } from '../types';

const SAFE_LOCALES = new Set(['ko', 'en']);

export function escapeHtml(value: unknown): string {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function encodePathSegment(value: unknown): string {
    return encodeURIComponent(String(value ?? ''));
}

export function getSafeLocale(value: unknown): 'ko' | 'en' {
    return value === 'ko' || value === 'en' ? value : 'ko';
}

export function safeRedirectPath(value: string | undefined | null, requestUrl: string, fallback = '/'): string {
    if (!value) return fallback;

    try {
        const currentUrl = new URL(requestUrl);
        const redirectUrl = new URL(value, currentUrl.origin);
        if (redirectUrl.origin !== currentUrl.origin) return fallback;
        return `${redirectUrl.pathname}${redirectUrl.search}${redirectUrl.hash}`;
    } catch {
        return fallback;
    }
}

export function setLocaleCookie(c: Context, locale: string): void {
    const safeLocale = SAFE_LOCALES.has(locale) ? locale : 'ko';
    setCookie(c, 'lang', safeLocale, {
        httpOnly: true,
        secure: true,
        sameSite: 'Lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
    });
}

export async function requireSameOrigin(c: Context<{ Bindings: Bindings }>, next: Next) {
    const method = c.req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
        await next();
        return;
    }

    const origin = c.req.header('Origin');
    const fetchSite = c.req.header('Sec-Fetch-Site');
    if (fetchSite === 'cross-site') {
        return c.text('Invalid request origin', 403);
    }

    if (!origin) {
        await next();
        return;
    }

    const requestOrigin = new URL(c.req.url).origin;
    if (origin !== requestOrigin) {
        return c.text('Invalid request origin', 403);
    }

    await next();
}

const HTML_CSP = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    // Turning private tracking on is a form POST that ends at GitHub after redirects.
    "form-action 'self' https://github.com",
].join('; ');

// The card carries its own <style> block and is only embedded as an image.
const SVG_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'";
const OTHER_CSP = "default-src 'none'; frame-ancestors 'none'";

function contentSecurityPolicy(contentType: string): string {
    if (contentType.startsWith('text/html')) return HTML_CSP;
    if (contentType.startsWith('image/svg+xml')) return SVG_CSP;
    return OTHER_CSP;
}

export async function securityHeaders(c: Context, next: Next) {
    await next();
    c.header('Content-Security-Policy', contentSecurityPolicy(c.res.headers.get('Content-Type') ?? ''));
    c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
    c.header('X-Frame-Options', 'DENY');
    c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}
