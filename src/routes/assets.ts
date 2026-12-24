import { Hono } from 'hono';
import { ASSETS } from '../shared/assets';
import { Bindings } from '../types';

export const assetsRouter = new Hono<{ Bindings: Bindings }>({ strict: false });

assetsRouter.get('/:name', (c) => {
    const name = c.req.param('name');
    if (!Object.hasOwn(ASSETS, name)) return c.notFound();

    const { body, contentType, version } = ASSETS[name];
    // Only the current version may be kept for long: during a deployment a page
    // can ask an old Worker for a new version or the other way round.
    const cacheControl = c.req.query('v') === version ? 'public, max-age=31536000, immutable' : 'no-cache';
    return c.body(body, 200, { 'Content-Type': contentType, 'Cache-Control': cacheControl });
});
