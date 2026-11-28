import { Hono } from 'hono';
import { Database } from '../shared/db';
import { getAuthUser } from '../middleware/auth';
import { renderLayout } from '../shared/style';
import { Bindings } from '../types';
import { Locale, getT } from '../shared/i18n';
import { encodePathSegment, escapeHtml, getSafeLocale } from '../shared/security';

import { getCookie } from 'hono/cookie';
import { buildSuggestions } from '../pet/suggestions';
import { REWARDS, STREAK_BONUS_EVERY } from '../pet/rewards';

export const viewsRouter = new Hono<{ Bindings: Bindings }>({ strict: false });

// Helper to determine locale from request
const getLocale = (c: any): Locale => {
    // 1. Check cookie
    const cookieLang = getCookie(c, 'lang');
    if (cookieLang === 'ko' || cookieLang === 'en') return cookieLang;

    // 2. Check header
    const lang = c.req.header('Accept-Language');
    if (lang && lang.toLowerCase().startsWith('ko')) return 'ko';
    return getSafeLocale('en');
};

viewsRouter.get('/', async (c) => {
    const db = new Database(c.env.DB);
    const user = await getAuthUser(c, db);
    const locale = getLocale(c);
    const t = getT(locale);

    if (user && c.req.query('no_redirect') !== 'true') {
        return c.redirect('/dashboard');
    }

    return c.html(renderLayout(t('home_title'), `
        <div class="glass-card" style="text-align: center; border: none; padding: 4rem 2rem;">
            <h1 style="font-size: 3rem; margin-bottom: 1.5rem;">${t('home_title')}</h1>
            <p style="font-size: 1.25rem; color: var(--muted); margin-bottom: 3rem; max-width: 600px; margin-left: auto; margin-right: auto;">
                ${t('home_subtitle')}
            </p>
            ${user ? `
                <a href="/dashboard" class="btn">${t('nav_dashboard')}</a>
            ` : `
                <a href="/auth/login" class="btn">${t('nav_login')}</a>
            `}
        </div>
        <div style="margin-top: 3rem; display: grid; grid-template-columns: 1fr 1fr; gap: 2rem;">
            <div class="glass-card" style="padding: 2rem; border-color: var(--hairline-soft);">
                <h3 style="margin-bottom: 1rem;">${t('home_card1_title')}</h3>
                <p style="color: var(--muted); font-size: 1rem;">${t('home_card1_desc')}</p>
            </div>
            <div class="glass-card" style="padding: 2rem; border-color: var(--hairline-soft);">
                <h3 style="margin-bottom: 1rem;">${t('home_card2_title')}</h3>
                <p style="color: var(--muted); font-size: 1rem;">${t('home_card2_desc')}</p>
            </div>
        </div>
    `, user ? { username: user.githubUsername } : undefined, locale));
});

viewsRouter.get('/dashboard', async (c) => {
    const db = new Database(c.env.DB);
    const user = await getAuthUser(c, db);
    const locale = getLocale(c);
    const t = getT(locale);
    if (!user) return c.redirect('/auth/login');

    const pet = await db.fetchPet(user.userId);
    if (!pet) return c.redirect('/onboarding');
    const safeUsername = escapeHtml(user.githubUsername);
    const usernamePath = encodePathSegment(user.githubUsername);
    const origin = new URL(c.req.url).origin;
    const difficultyLabel = {
        easy: t('onboard_diff_easy'),
        normal: t('onboard_diff_normal'),
        hard: t('onboard_diff_hard'),
    }[pet.difficulty];

    const now = Math.floor(Date.now() / 1000);
    const sevenDaysAgo = now - 7 * 24 * 60 * 60;
    const activities = await db.fetchActivitySince(user.userId, sevenDaysAgo);

    const getEventIcon = (type: string) => {
        const t = type.toLowerCase();
        if (t.includes('push')) return '📦';
        if (t.includes('pullrequestreview')) return '👁️';
        if (t.includes('pullrequest')) return '🔀';
        if (t.includes('issue')) return '🎫';
        if (t === 'evolution') return '✨';
        if (t === 'streak_bonus') return '🔥';
        if (t.includes('create')) return '🏗️';
        if (t.includes('fork')) return '🌱';
        return '⚡';
    };

    const getEventName = (type: string): string => {
        switch (type) {
            case 'PushEvent': return t('ev_push');
            case 'PullRequestEvent': return t('ev_pr');
            case 'PullRequestReviewEvent': return t('ev_review');
            case 'PullRequestReviewCommentEvent':
            case 'IssueCommentEvent': return t('ev_comment');
            case 'CreateEvent': return t('ev_create');
            case 'ForkEvent': return t('ev_fork');
            case 'IssuesEvent': return t('ev_issue');
            case 'evolution': return t('ev_evolution');
            case 'streak_bonus': return t('ev_streak');
            default: return t('ev_other');
        }
    };
    const stageName = (stage: number) => t((['stage0_name', 'stage1_name', 'stage2_name', 'stage3_name', 'stage4_name'] as const)[Math.max(0, Math.min(4, stage))]);

    const suggestions = buildSuggestions(pet, locale, now);

    return c.html(renderLayout(t('nav_dashboard'), `
        <div class="glass-card" style="margin-bottom: 2rem; position: relative; padding: 3rem;">
            <div style="position: absolute; top: 2rem; right: 2rem;">
                <a href="/guide" style="color: var(--muted); font-size: 0.9rem; text-decoration: underline; font-weight: 500;">${t('nav_guide')}</a>
            </div>
            <div style="display: flex; flex-direction: column; align-items: center; margin-bottom: 3rem;">
                <img src="/api/card/${usernamePath}?lang=${locale}&t=${Date.now()}" alt="${escapeHtml(t('alt_pet_card', { name: pet.name }))}" style="border-radius: 14px; width: 100%; max-width: 420px; box-shadow: var(--shadow); margin-bottom: 1rem;"/>
                <div style="display: flex; gap: 0.5rem; align-items: center;">
                    <span style="font-size: 0.85rem; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em;">${t('onboard_label_diff')}:</span>
                    <span style="padding: 0.25rem 0.75rem; border-radius: 20px; font-size: 0.85rem; font-weight: 700; background: ${pet.difficulty === 'hard' ? 'rgba(244, 67, 54, 0.1)' : pet.difficulty === 'easy' ? 'rgba(76, 175, 80, 0.1)' : 'rgba(33, 150, 243, 0.1)'}; color: ${pet.difficulty === 'hard' ? '#f44336' : pet.difficulty === 'easy' ? '#4caf50' : '#2196f3'}; border: 1px solid currentColor;">
                        ${difficultyLabel.split(' ')[0]}
                    </span>
                </div>
            </div>

                <details open style="margin-bottom: 2rem;">
                    <summary style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 1.5rem; cursor: pointer; list-style: none;">
                        <h2 style="margin: 0; font-size: 1.25rem; display: inline-flex; align-items: center; gap: 0.5rem;">
                            <span class="summary-arrow" aria-hidden="true" style="font-size: 0.8em; opacity: 0.5;">▼</span> ${t('dash_activity')}
                        </h2>
                        <span style="font-size: 0.8rem; color: var(--muted); background: var(--surface-soft); padding: 0.25rem 0.75rem; border-radius: 20px; border: 1px solid var(--hairline);">${t('dash_sync_info')}</span>
                    </summary>
                    ${activities.length > 0 ? `
                        <div style="display: flex; flex-direction: column; gap: 0.75rem;">
                            ${activities.map((a: any) => {
        const eventName = getEventName(a.event_type);
        let detail: string = a.repo_name || 'GitChi';
        if (a.event_type === 'evolution') {
            const stage = Number(String(a.notes || '').match(/\d+/)?.[0] ?? 0);
            detail = t('ev_evolved_to', { stage: stageName(stage) });
        } else if (a.event_type === 'streak_bonus') {
            const days = Number(String(a.notes || '').match(/\((\d+)/)?.[1] ?? STREAK_BONUS_EVERY);
            detail = t('ev_streak_note', { n: days });
        }

        const dateObj = new Date(a.scored_at * 1000);
        const timeStr = `${(dateObj.getMonth() + 1).toString().padStart(2, '0')}/${dateObj.getDate().toString().padStart(2, '0')} ${dateObj.getHours().toString().padStart(2, '0')}:${dateObj.getMinutes().toString().padStart(2, '0')}`;

        const statDetails = [];
        if (a.xp_delta > 0) statDetails.push(`<span style="color: var(--primary);">+${a.xp_delta} XP</span>`);
        if (a.hunger_delta > 0) statDetails.push(`<span style="color: #e67e22;">+${a.hunger_delta} ${t('stat_food')}</span>`);
        if (a.happiness_delta > 0) statDetails.push(`<span style="color: #f1c40f;">+${a.happiness_delta} ${t('stat_happy')}</span>`);

        const repoNameDisplay = escapeHtml(detail);
        const safeEventName = escapeHtml(eventName);
        const safeTimeStr = escapeHtml(timeStr);

        return `
                                <div style="display: flex; align-items: center; justify-content: space-between; padding: 1rem; background: var(--surface-soft); border-radius: 12px; border: 1px solid var(--hairline);">
                                    <div style="display: flex; align-items: center; gap: 1rem;">
                                        <span style="font-size: 1.5rem;">${getEventIcon(a.event_type)}</span>
                                        <div>
                                            <div style="font-weight: 600; font-size: 1rem; color: var(--ink); ">${safeEventName}</div>
                                            <div style="font-size: 0.85rem; color: var(--muted);">${repoNameDisplay}</div>
                                        </div>
                                    </div>
                                    <div style="text-align: right;">
                                        <div style="font-weight: 700; font-size: 0.9rem; display: flex; gap: 0.5rem; justify-content: flex-end;">
                                            ${statDetails.length > 0 ? statDetails.join(' ') : `<span style="color: var(--muted);">${t('ev_other')}</span>`}
                                        </div>
                                        <div style="font-size: 0.8rem; color: var(--muted);">${safeTimeStr}</div>
                                    </div>
                                </div>
                                `;
    }).join('')}
                        </div>
                    ` : `
                        <p style="color: var(--muted); font-size: 0.9rem;">${t('dash_no_activity')}</p>
                    `}
                </details>

                <h3 style="margin-bottom: 1rem; display: flex; align-items: center; gap: 0.5rem; border-top: 1px solid var(--hairline); padding-top: 2rem;">
                    ${t('dash_share_title')}
                </h3>
                <p style="color: var(--muted); font-size: 0.9rem; margin-bottom: 0.5rem;">${t('dash_share_desc')}</p>
                <div class="code-snippet" id="snippet" onclick="copySnippet()">
                    [![GitChi](${origin}/api/card/${usernamePath})](${origin}/dashboard)
                </div>
                <p id="copy-msg" style="color: var(--primary); font-size: 0.8rem; height: 1rem; opacity: 0; transition: opacity 0.2s; margin-bottom: 1rem;">${t('dash_copied')}</p>

                <details style="margin-top: 1rem;">
                    <summary style="cursor: pointer; color: var(--muted); font-size: 0.9rem; font-weight: 600; outline: none;">
                        ${t('dash_how_to')}
                    </summary>
                    <div style="margin-top: 1.5rem; padding-left: 0.5rem; border-left: 2px solid var(--hairline);">
                        <div class="guide-step">
                            <div class="step-number">1</div>
                            <p style="font-size: 0.9rem;">${t('dash_step1')}</p>
                        </div>
                        <div class="guide-step">
                            <div class="step-number">2</div>
                            <p style="font-size: 0.9rem;">${t('dash_step2')}</p>
                        </div>
                        <div class="guide-step">
                            <div class="step-number">3</div>
                            <p style="font-size: 0.9rem;">${t('dash_step3')}</p>
                        </div>
                    </div>
                </details>
            </div>

            <!-- Settings -->
            <div class="glass-card" style="margin-bottom: 2rem; border-color: var(--hairline-soft);">
                <h2 style="margin-bottom: 1rem; font-size: 1.25rem;">${t('dash_settings_title')}</h2>
                <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 1rem; padding: 1.5rem; background: var(--surface-soft); border-radius: 12px; border: 1px solid var(--hairline);">
                    <div>
                        <div style="font-weight: 700; font-size: 1.05rem; color: var(--ink); margin-bottom: 0.25rem;">${t('dash_private_repo')}</div>
                        <div style="font-size: 0.9rem; color: var(--muted); margin-bottom: 0.75rem;">${t('dash_private_desc')}</div>
                        <div style="display: inline-flex; align-items: center; gap: 0.5rem; font-size: 0.85rem; font-weight: 600; padding: 0.25rem 0.75rem; border-radius: 20px; background: ${user.allowPrivateRepos ? 'rgba(16, 185, 129, 0.1)' : 'rgba(100, 116, 139, 0.1)'}; color: ${user.allowPrivateRepos ? '#10b981' : '#64748b'}; border: 1px solid currentColor;">
                            <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: currentColor;"></span>
                            ${user.allowPrivateRepos ? t('dash_private_status_on') : t('dash_private_status_off')}
                        </div>
                    </div>
                    <div>
                        <form action="/api/user/settings" method="POST">
                            <input type="hidden" name="allowPrivateRepos" value="${user.allowPrivateRepos ? 'false' : 'true'}" />
                            <button type="submit" class="btn ${user.allowPrivateRepos ? 'btn-secondary' : ''}" style="${user.allowPrivateRepos ? 'border-color: var(--hairline);' : ''}">
                                ${user.allowPrivateRepos ? t('dash_btn_private_off') : t('dash_btn_private_on')}
                            </button>
                        </form>
                    </div>
                </div>
            </div>

            <!-- Actions -->
            <div class="glass-card" style="margin-bottom: 2rem; border: 1px solid rgba(244, 67, 54, 0.2);">
                <h2 style="color: #c13515; margin-bottom: 1rem; font-size: 1.1rem;">${t('dash_danger_zone')}</h2>
                <p style="color: var(--muted); font-size: 0.9rem; margin-bottom: 1.5rem;">
                    ${t('dash_danger_desc')}
                </p>
                <div style="display: flex; gap: 1rem; align-items: center;">
                    <form action="/api/pet/reset" method="POST" onsubmit="return confirm(${escapeHtml(JSON.stringify(t('confirm_reset')))})">
                        <button type="submit" class="btn" style="background: rgba(244, 67, 54, 0.05); color: #c13515; border: 1px solid rgba(244, 67, 54, 0.2);">${t('dash_btn_restart')}</button>
                    </form>
                    <form action="/api/user/delete" method="POST" onsubmit="event.preventDefault(); const res = prompt('To delete, type DELETE:'); if(res === 'DELETE') this.submit();">
                        <input type="hidden" name="confirm" value="DELETE" />
                        <button type="submit" class="btn" style="background: #c13515; color: #fff;">${t('dash_btn_delete')}</button>
                    </form>
                    ${pet.stage === 4 ? `
                    <form action="/api/pet/retire?petId=${encodePathSegment(pet.petId)}" method="POST" onsubmit="return confirm(${escapeHtml(JSON.stringify(t('confirm_retire')))})">
                        <button type="submit" class="btn btn-secondary">${t('dash_btn_retire')}</button>
                    </form>
                    ` : ''}
                </div>
            </div>
        </div>

        <aside id="tips-box" role="dialog" aria-labelledby="tips-title" style="position: fixed; right: 1.5rem; bottom: 1.5rem; z-index: 200; width: min(360px, calc(100vw - 2rem)); background: var(--canvas); border: 1px solid var(--hairline); border-radius: 16px; box-shadow: var(--shadow); padding: 1.25rem 1.25rem 1rem; animation: tips-in 0.35s ease-out;">
            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.75rem; flex-wrap: nowrap;">
                <strong id="tips-title" style="font-size: 1rem; color: var(--ink);">💡 ${t('tips_title')}</strong>
                <button type="button" onclick="closeTips()" aria-label="${t('tips_close')}" style="background: none; border: none; font-size: 1.25rem; line-height: 1; cursor: pointer; color: var(--muted); padding: 0.25rem;">&times;</button>
            </div>
            <ul style="list-style: none; display: flex; flex-direction: column; gap: 0.6rem;">
                ${suggestions.map((s) => `
                <li style="display: flex; gap: 0.6rem; align-items: flex-start; flex-wrap: nowrap; font-size: 0.875rem; color: var(--body); line-height: 1.45;">
                    <span style="flex-shrink: 0;">${s.icon}</span>
                    <span>${escapeHtml(s.text)}</span>
                </li>`).join('')}
            </ul>
        </aside>
        <style>
            @keyframes tips-in { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
            #tips-box.hide { opacity: 0; transform: translateY(12px); transition: opacity 0.2s, transform 0.2s; pointer-events: none; }
            @media (max-width: 768px) { #tips-box { right: 1rem !important; bottom: 1rem !important; } }
        </style>

        <script>
            function closeTips() {
                const box = document.getElementById('tips-box');
                box.classList.add('hide');
                setTimeout(() => box.remove(), 200);
            }
            function copySnippet() {
                const text = document.getElementById('snippet').innerText.trim();
                navigator.clipboard.writeText(text).then(() => {
                    const msg = document.getElementById('copy-msg');
                    msg.style.opacity = '1';
                    setTimeout(() => msg.style.opacity = '0', 2000);
                });
            }
        </script>
    `, { username: safeUsername }, locale));
});

viewsRouter.get('/onboarding', async (c) => {
    const db = new Database(c.env.DB);
    const user = await getAuthUser(c, db);
    const locale = getLocale(c);
    const t = getT(locale);
    if (!user) return c.redirect('/auth/login');

    const pet = await db.fetchPet(user.userId);
    if (pet) return c.redirect('/dashboard');

    return c.html(renderLayout(t('onboard_title'), `
        <div class="glass-card">
            <h1>${t('onboard_title')}</h1>
            <p style="color: var(--muted); margin-bottom: 2rem;">${t('onboard_desc')}</p>
            <form action="/api/pet" method="POST">
                <label style="display: block; margin-bottom: 0.5rem; font-weight: 600;">${t('onboard_label_name')}</label>
                <input name="name" placeholder="${escapeHtml(t('onboard_name_placeholder'))}" required maxlength="20"/>
                
                <label style="display: block; margin-bottom: 0.5rem; font-weight: 600;">${t('onboard_label_diff')}</label>
                <select name="difficulty">
                    <option value="easy">${t('onboard_diff_easy')}</option>
                    <option value="normal" selected>${t('onboard_diff_normal')}</option>
                    <option value="hard">${t('onboard_diff_hard')}</option>
                </select>
                
                <button type="submit" class="btn" style="width: 100%;">${t('onboard_btn_submit')}</button>
            </form>
        </div>
    `, { username: user.githubUsername }, locale));
});

viewsRouter.get('/guide', async (c) => {
    const db = new Database(c.env.DB);
    const user = await getAuthUser(c, db);
    const locale = getLocale(c);
    const t = getT(locale);

    const formatReward = (r: { hunger: number; happiness: number; xp: number }) => [
        r.hunger > 0 ? `+${r.hunger} ${t('guide_fullness')}` : '',
        r.happiness > 0 ? `+${r.happiness} ${t('guide_happiness')}` : '',
        r.xp > 0 ? `+${r.xp} XP` : '',
    ].filter(Boolean).join(', ');
    const rewardRows: Array<[string, { hunger: number; happiness: number; xp: number }, string?]> = [
        [t('action_push'), REWARDS.push, t('action_push_note', { q: REWARDS.pushQualityXp, h: REWARDS.pushDescriptive.hunger, x: REWARDS.pushDescriptive.xp })],
        [t('action_pr_open'), REWARDS.prOpened],
        [t('action_pr_merge'), REWARDS.prMerged],
        [t('action_review'), REWARDS.review],
        [t('action_comment'), REWARDS.comment],
        [t('action_create_fork'), REWARDS.createFork],
        [t('action_issue_close'), REWARDS.issueClosed],
        [t('action_multi_repo'), REWARDS.multiRepo],
        [t('action_streak', { n: STREAK_BONUS_EVERY }), REWARDS.streak],
    ];

    return c.html(renderLayout(t('nav_guide'), `
        <h1>${t('guide_title')}</h1>
        <p style="color: var(--muted); margin-bottom: 2rem;">${t('guide_subtitle')}</p>

        <div class="glass-card" style="margin-bottom: 2rem;">
            <h2>${t('guide_stats_title')}</h2>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 2rem; margin-top: 1rem;">
                <div>
                    <h3 style="color: var(--ink); margin-bottom: 0.5rem;">${t('guide_fullness')}</h3>
                    <p style="font-size: 1rem; color: var(--muted);">${t('guide_fullness_desc')}</p>
                </div>
                <div>
                    <h3 style="color: var(--ink); margin-bottom: 0.5rem;">${t('guide_happiness')}</h3>
                    <p style="font-size: 1rem; color: var(--muted);">${t('guide_happiness_desc')}</p>
                </div>
                <div>
                    <h3 style="color: var(--ink); margin-bottom: 0.5rem;">${t('guide_xp')}</h3>
                    <p style="font-size: 1rem; color: var(--muted);">${t('guide_xp_desc')}</p>
                </div>
            </div>
        </div>

        <div class="glass-card" style="margin-bottom: 2rem;">
            <h2>${t('guide_diff_title')}</h2>
            <p style="color: var(--muted); font-size: 1rem; margin-bottom: 1.5rem;">${t('guide_diff_desc')}</p>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem;">
                <div style="padding: 1.25rem; border-radius: 12px; background: rgba(76, 175, 80, 0.05); border: 1px solid rgba(76, 175, 80, 0.2);">
                    <div style="font-weight: 800; color: #4caf50; margin-bottom: 0.5rem; display: flex; align-items: center; gap: 0.5rem;">
                        <span style="font-size: 1.25rem;">🌱</span> ${t('onboard_diff_easy').split(' ')[0]}
                    </div>
                    <div style="font-size: 0.9rem; color: var(--muted);">${t('guide_diff_table_easy')}</div>
                </div>
                <div style="padding: 1.25rem; border-radius: 12px; background: rgba(33, 150, 243, 0.05); border: 1px solid rgba(33, 150, 243, 0.2);">
                    <div style="font-weight: 800; color: #2196f3; margin-bottom: 0.5rem; display: flex; align-items: center; gap: 0.5rem;">
                        <span style="font-size: 1.25rem;">⚖️</span> ${t('onboard_diff_normal').split(' ')[0]}
                    </div>
                    <div style="font-size: 0.9rem; color: var(--muted);">${t('guide_diff_table_normal')}</div>
                </div>
                <div style="padding: 1.25rem; border-radius: 12px; background: rgba(244, 67, 54, 0.05); border: 1px solid rgba(244, 67, 54, 0.2);">
                    <div style="font-weight: 800; color: #f44336; margin-bottom: 0.5rem; display: flex; align-items: center; gap: 0.5rem;">
                        <span style="font-size: 1.25rem;">🔥</span> ${t('onboard_diff_hard').split(' ')[0]}
                    </div>
                    <div style="font-size: 0.9rem; color: var(--muted);">${t('guide_diff_table_hard')}</div>
                </div>
            </div>
        </div>

        <div class="glass-card" style="margin-bottom: 2rem;">
            <h2>${t('guide_table_title')}</h2>
            <p style="color: var(--muted); font-size: 1rem; margin-bottom: 1.5rem;">${t('guide_table_desc')}</p>
            <table style="width: 100%; border-collapse: collapse; font-size: 1rem;">
                <thead>
                    <tr style="border-bottom: 1px solid var(--hairline); text-align: left;">
                        <th style="padding: 1rem;">${t('guide_action')}</th>
                        <th style="padding: 1rem;">${t('guide_bonus')}</th>
                    </tr>
                </thead>
                <tbody>
                    ${rewardRows.map(([label, r, note]) => `
                    <tr style="border-bottom: 1px solid var(--hairline);">
                        <td style="padding: 1rem;">${label}${note ? `<div style="font-size: 0.8rem; color: var(--muted);">${note}</div>` : ''}</td>
                        <td style="padding: 1rem; color: var(--primary); font-weight: 600;">${formatReward(r)}</td>
                    </tr>`).join('')}
                </tbody>
            </table>
            <p style="color: var(--muted); font-size: 0.85rem; margin-top: 1rem;">${t('guide_table_note')}</p>
        </div>

        <div class="glass-card" style="margin-bottom: 2rem;">
            <h2>${t('guide_life_title')}</h2>
            <div style="margin-top: 1rem;">
                <div class="guide-step">
                    <div class="step-number">0</div>
                    <div>
                        <strong>${t('stage0_name')}</strong>
                        <p style="font-size: 0.9rem; color: var(--muted);">${t('stage0_desc')}</p>
                    </div>
                </div>
                <div class="guide-step">
                    <div class="step-number">1</div>
                    <div>
                        <strong>${t('stage1_name')}</strong>
                        <p style="font-size: 0.9rem; color: var(--muted);">${t('stage1_desc')}</p>
                    </div>
                </div>
                <div class="guide-step">
                    <div class="step-number">2</div>
                    <div>
                        <strong>${t('stage2_name')}</strong>
                        <p style="font-size: 0.9rem; color: var(--muted);">${t('stage2_desc')}</p>
                    </div>
                </div>
                <div class="guide-step">
                    <div class="step-number">3</div>
                    <div>
                        <strong>${t('stage3_name')}</strong>
                        <p style="font-size: 0.9rem; color: var(--muted);">${t('stage3_desc')}</p>
                    </div>
                </div>
                <div class="guide-step">
                    <div class="step-number">4</div>
                    <div>
                        <strong>${t('stage4_name')}</strong>
                        <p style="font-size: 0.9rem; color: var(--muted);">${t('stage4_desc')}</p>
                    </div>
                </div>
            </div>
        </div>
    `, user ? { username: user.githubUsername } : undefined, locale));
});
