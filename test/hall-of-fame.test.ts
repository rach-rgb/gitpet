import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from 'cloudflare:test';
import { send, sessionFor } from './auth-helpers';
import { DAY, NOW, resetDb, seedUser } from './helpers';

beforeEach(async () => {
    await resetDb();
    vi.spyOn(console, 'log').mockImplementation(() => {});
});

async function seedEntry(userId: string, name: string, retiredAt: number) {
    await env.DB.prepare(`
        INSERT INTO hall_of_fame (history_id, user_id, pet_id, name, stage, trait, difficulty, xp, streak_longest, born_at, retired_at)
        VALUES (?, ?, ?, ?, 4, 'collaborator', 'hard', 1600, 12, ?, ?)
    `).bind(crypto.randomUUID(), userId, `pet-${name}`, name, retiredAt - 99 * DAY, retiredAt).run();
}

const page = async (userId: string, lang = 'en') =>
    (await send('/hall-of-fame', { headers: { Cookie: `${await sessionFor(userId)}; lang=${lang}` } })).text();

describe('hall of fame page', () => {
    it("lists only the user's retired pets, latest first", async () => {
        await seedUser('u1');
        await seedUser('u2');
        await seedEntry('u1', 'Older', NOW - 50 * DAY);
        await seedEntry('u1', 'Newer', NOW);
        await seedEntry('u2', 'Stranger', NOW);

        const html = await page('u1');

        expect(html.match(/data-testid="hof-entry"/g)).toHaveLength(2);
        expect(html.indexOf('Newer')).toBeLessThan(html.indexOf('Older'));
        expect(html).not.toContain('Stranger');
        expect(html).toContain('<svg class="hof-sprite"');
        expect(html).toContain('100 days');
        expect(html).toContain('1600 XP');
        expect(html).toContain('datetime="2026-12-20T12:00:00.000Z">2026-12-20</time>');
    });

    it('escapes pet names', async () => {
        await seedUser('u1');
        await seedEntry('u1', '<b>x"', NOW);

        const html = await page('u1');

        expect(html).not.toContain('<b>x');
        expect(html).toContain('&lt;b&gt;x&quot;');
    });

    it.each(['ko', 'en'])('explains an empty hall in %s', async (lang) => {
        await seedUser('u1');

        const html = await page('u1', lang);

        expect(html).toContain(lang === 'ko' ? '아직 은퇴한 펫이 없어요' : 'No retired pets yet');
        expect(html).toContain('href="/onboarding" class="btn btn-sm"');
    });
});
