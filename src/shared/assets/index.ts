import { APP_SCRIPT } from './script';
import { APP_STYLE } from './style';

export interface Asset {
    body: string;
    contentType: string;
    version: string;
}

/** FNV-1a. It only tells cached copies apart; it is not an integrity check. */
function contentHash(text: string): string {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
}

const asset = (body: string, contentType: string): Asset => ({ body, contentType, version: contentHash(body) });

export const ASSETS: Record<string, Asset> = {
    'app.js': asset(APP_SCRIPT, 'text/javascript; charset=UTF-8'),
    'app.css': asset(APP_STYLE, 'text/css; charset=UTF-8'),
};

export const assetUrl = (name: 'app.js' | 'app.css'): string => `/assets/${name}?v=${ASSETS[name].version}`;
