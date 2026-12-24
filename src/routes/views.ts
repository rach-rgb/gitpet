import { Hono } from 'hono';
import { Database } from '../shared/db';
import { getAuthUser } from '../middleware/auth';
import { renderLayout } from '../shared/style';
import { Bindings } from '../types';
import { Locale, getT } from '../shared/i18n';
import { encodePathSegment, escapeHtml, getSafeLocale } from '../shared/security';
import { selectSprite } from '../card/renderer';
import { SpriteRenderer } from '../card/sprite-renderer';
import type { HallOfFameEntry } from '../shared/types';

import { getCookie } from 'hono/cookie';
import { buildSuggestions } from '../pet/suggestions';
import { CONDITION_PENALTY_THRESHOLD, CONDITION_PER_ACTIVITY, REWARDS, STREAK_BONUS_EVERY } from '../pet/rewards';
import { EVOLUTION_THRESHOLDS, resolveEvolutionStages } from '../pet/evolution';

const SYNC_INTERVAL_SEC = 30 * 60;

export const viewsRouter = new Hono<{ Bindings: Bindings }>({ strict: false });

type T = ReturnType<typeof getT>;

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

interface ConfirmDialogOptions {
    id: string;
    title: string;
    /** Trusted HTML (callers escape user data). */
    body: string;
    action: string;
    confirmName: string;
    confirmValue?: string;
    typeToConfirm?: string;
    /** Trusted HTML. */
    typeToConfirmLabel?: string;
    confirmLabel: string;
    buttonClass: string;
    cancelLabel: string;
    /** Prefix for data-testid on the dialog buttons. */
    testId?: string;
}

function renderConfirmDialog(o: ConfirmDialogOptions): string {
    return `
        <dialog id="${o.id}" class="modal" aria-labelledby="${o.id}-title">
            <form method="POST" action="${escapeHtml(o.action)}" class="modal-body">
                <h2 id="${o.id}-title">${o.title}</h2>
                <div class="modal-content">${o.body}</div>
                ${o.typeToConfirm ? `
                    <label class="form-label text-sm" for="${o.id}-input">${o.typeToConfirmLabel}</label>
                    <input id="${o.id}-input" name="${o.confirmName}" autocomplete="off" autocapitalize="off" spellcheck="false" data-expect="${escapeHtml(o.typeToConfirm)}" ${o.testId ? `data-testid="${o.testId}-input"` : ''} required />
                ` : `<input type="hidden" name="${o.confirmName}" value="${escapeHtml(o.confirmValue ?? '')}" />`}
                <div class="modal-actions">
                    <button type="button" class="btn btn-ghost" data-close ${o.testId ? `data-testid="${o.testId}-cancel-button"` : ''}>${o.cancelLabel}</button>
                    <button type="submit" class="btn ${o.buttonClass}" ${o.testId ? `data-testid="${o.testId}-confirm-button"` : ''}>${o.confirmLabel}</button>
                </div>
            </form>
        </dialog>`;
}

/** `minimum` keeps a sliver visible when the value is zero. */
const meterBar = (width: string, minimum = false) =>
    `<svg class="meter-bar" aria-hidden="true" focusable="false">${minimum ? '<rect class="meter-min" width="6" height="100%" rx="3"/>' : ''}<rect class="meter-fill" width="${width}" height="100%" rx="5"/></svg>`;

const stageKeys = ['stage0_name', 'stage1_name', 'stage2_name', 'stage3_name', 'stage4_name'] as const;
const stageName = (t: T, stage: number) => t(stageKeys[Math.max(0, Math.min(4, stage))]);

viewsRouter.get('/', async (c) => {
    const db = new Database(c.env.DB);
    const user = await getAuthUser(c, db);
    const locale = getLocale(c);
    const t = getT(locale);

    if (user && c.req.query('no_redirect') !== 'true') {
        return c.redirect('/dashboard');
    }

    return c.html(renderLayout(t('home_title'), `
        <section class="card card--plain card--hero">
            <h1 class="hero-title">${t('home_title')}</h1>
            <p class="lead">${t('home_subtitle')}</p>
            ${user
                ? `<a href="/dashboard" class="btn" data-testid="home-dashboard-link">${t('nav_dashboard')}</a>`
                : `<a href="/auth/login" class="btn" data-testid="home-login-button">${t('nav_login')}</a>`}
        </section>
        <div class="grid-2 home-features">
            <div class="card card--soft">
                <h3>${t('home_card1_title')}</h3>
                <p class="muted">${t('home_card1_desc')}</p>
            </div>
            <div class="card card--soft">
                <h3>${t('home_card2_title')}</h3>
                <p class="muted">${t('home_card2_desc')}</p>
            </div>
        </div>
    `, user ? { username: user.githubUsername } : undefined, locale, 'home', c.req.query('notice')));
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
    const evolutions = resolveEvolutionStages(await db.fetchEvolutions(pet.petId));
    const stageByLogId = new Map(evolutions.map((e) => [e.log_id, e.stage]));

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

    const renderActivity = (a: any) => {
        let detail: string = a.repo_name || 'GitChi';
        if (a.event_type === 'evolution') {
            const stage = stageByLogId.get(a.log_id) ?? pet.stage;
            detail = t('ev_evolved_to', { stage: stageName(t, stage) });
        } else if (a.event_type === 'streak_bonus') {
            const days = Number(String(a.notes || '').match(/\((\d+)/)?.[1] ?? STREAK_BONUS_EVERY);
            detail = t('ev_streak_note', { n: days });
        }

        const dateObj = new Date(a.scored_at * 1000);
        const timeStr = `${(dateObj.getUTCMonth() + 1).toString().padStart(2, '0')}/${dateObj.getUTCDate().toString().padStart(2, '0')} ${dateObj.getUTCHours().toString().padStart(2, '0')}:${dateObj.getUTCMinutes().toString().padStart(2, '0')} UTC`;

        const deltas = [];
        if (a.xp_delta > 0) deltas.push(`<span class="delta-xp">+${a.xp_delta} XP</span>`);
        if (a.hunger_delta > 0) deltas.push(`<span class="delta-food">+${a.hunger_delta} ${t('stat_condition')}</span>`);

        return `
            <li class="activity-item">
                <div class="activity-main">
                    <span class="activity-icon" aria-hidden="true">${getEventIcon(a.event_type)}</span>
                    <div class="min-w-0">
                        <div class="activity-title">${escapeHtml(getEventName(a.event_type))}</div>
                        <div class="activity-sub">${escapeHtml(detail)}</div>
                    </div>
                </div>
                <div class="activity-meta">
                    ${deltas.length > 0 ? `<div class="activity-deltas">${deltas.join('')}</div>` : ''}
                    <time class="activity-time local-time" datetime="${dateObj.toISOString()}">${escapeHtml(timeStr)}</time>
                </div>
            </li>`;
    };

    const suggestions = buildSuggestions(pet, locale, now);

    // ----- Status panel data -----
    const formatAgo = (ts: number) => {
        const diff = Math.max(0, now - ts);
        if (diff < 60) return t('ago_now');
        if (diff < 3600) return t('ago_min', { n: Math.floor(diff / 60) });
        if (diff < 86400) return t('ago_hour', { n: Math.floor(diff / 3600) });
        return t('ago_day', { n: Math.floor(diff / 86400) });
    };
    const lastSync = Number(user.lastSync) || 0;
    const nextSyncMin = lastSync > 0 ? Math.max(1, Math.ceil((lastSync + SYNC_INTERVAL_SEC - now) / 60)) : 0;
    const syncText = lastSync > 0
        ? `${t('sync_last', { ago: formatAgo(lastSync) })} · ${t('sync_next', { n: Math.min(30, nextSyncMin) })}`
        : t('sync_never');

    const statBar = (label: string, value: number, cls: string) => {
        const v = Math.max(0, Math.min(100, Math.round(value)));
        const level = v >= 70 ? 'good' : v >= 40 ? 'mid' : 'low';
        return `
            <div class="stat">
                <div class="stat-head"><span>${label}</span><strong>${v}</strong></div>
                <div class="meter meter--${level} ${cls}" role="progressbar" aria-label="${escapeHtml(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}">${meterBar(`${v}%`)}</div>
            </div>`;
    };

    const threshold = pet.stage < 4 ? EVOLUTION_THRESHOLDS[pet.difficulty]?.[pet.stage] : undefined;
    const prevXp = pet.stage > 0 ? (EVOLUTION_THRESHOLDS[pet.difficulty]?.[pet.stage - 1]?.xp ?? 0) : 0;
    const xp = Math.floor(pet.xp);
    let evolutionHtml: string;
    if (!threshold) {
        evolutionHtml = `<p class="evo-note">${t('status_max')}</p>`;
    } else {
        const ratio = Math.max(0, Math.min(1, (xp - prevXp) / Math.max(1, threshold.xp - prevXp)));
        const xpLeft = Math.max(0, threshold.xp - xp);
        const daysLeft = Math.max(0, Math.ceil(threshold.days - (now - pet.bornAt) / 86400));
        const ready = xpLeft === 0 && daysLeft === 0;
        evolutionHtml = `
            <div class="stat">
                <div class="stat-head"><span>${t('status_next_evo', { stage: stageName(t, pet.stage + 1) })}</span><strong>${t('status_xp_progress', { xp, target: threshold.xp })}</strong></div>
                <div class="meter meter--xp" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(ratio * 100)}">${meterBar(`${(ratio * 100).toFixed(1)}%`, true)}</div>
            </div>
            ${ready
                ? `<p class="evo-note evo-note--ready">✨ ${t('status_ready')}</p>`
                : `<ul class="evo-checks">
                    <li class="${xpLeft === 0 ? 'done' : ''}">${xpLeft === 0 ? '✅' : '⭐'} ${xpLeft === 0 ? t('status_xp_progress', { xp, target: threshold.xp }) : t('status_xp_left', { n: xpLeft })}</li>
                    <li class="${daysLeft === 0 ? 'done' : ''}">${daysLeft === 0 ? '✅' : '⏳'} ${daysLeft === 0 ? t('status_days_ok') : t('status_days_left', { n: daysLeft })}</li>
                   </ul>`}`;
    }

    // Server renders UTC; the client script re-formats into the viewer's local date.
    const renderDate = (ts: number, cls: string) => {
        const iso = new Date(ts * 1000).toISOString();
        return `<time class="${cls} local-date" datetime="${iso}" title="${iso.slice(0, 10)}">${iso.slice(5, 10).replace('-', '/')}</time>`;
    };
    const stageDates = new Map<number, number>(evolutions.map((e) => [e.stage, e.scored_at]));
    stageDates.set(0, pet.bornAt);
    if (pet.hatchedAt) stageDates.set(1, pet.hatchedAt);
    const daysTogether = Math.floor(Math.max(0, now - pet.bornAt) / 86400) + 1;

    const stageTrack = [0, 1, 2, 3, 4].map((i) => {
        const reachedAt = i <= pet.stage ? stageDates.get(i) : undefined;
        return `
        <li class="stage-dot ${i < pet.stage ? 'is-done' : i === pet.stage ? 'is-current' : ''}" ${i === pet.stage ? 'aria-current="step"' : ''}>
            <span class="stage-dot-mark">${i < pet.stage ? '✓' : i}</span>
            <span class="stage-dot-label">${stageName(t, i)}</span>
            ${reachedAt ? renderDate(reachedAt, 'stage-dot-date') : ''}
        </li>`;
    }).join('');

    const traitLabel = pet.trait ? t(`trait_${pet.trait}` as 'trait_lone_coder') : t('status_trait_pending');
    const penalty = pet.condition < CONDITION_PENALTY_THRESHOLD;

    // Visible trait progress: share of activity per style (only meaningful until the trait locks).
    const tally = pet.trait ? null : await db.fetchTraitTally(user.userId);
    const styleScores = [
        { icon: '🦉', label: t('style_coder'), score: tally?.soloCommitScore ?? 0 },
        { icon: '🐕', label: t('style_collaborator'), score: tally?.socialScore ?? 0 },
        { icon: '📐', label: t('style_explorer'), score: tally?.diversityScore ?? 0 },
    ];
    const styleTotal = styleScores.reduce((sum, x) => sum + x.score, 0);
    const traitStyleHtml = pet.trait || styleTotal <= 0 ? '' : `
        <p class="text-xs muted trait-styles">${styleScores
            .map((x) => `${x.icon} ${escapeHtml(x.label)} ${Math.round((x.score / styleTotal) * 100)}%`)
            .join(' · ')}</p>`;

    const statusPanel = `
        <div class="status-panel">
            <div class="row-between mb-100">
                <h2 class="m-0">${t('status_title')}</h2>
                <span class="badge badge--${pet.difficulty}">${escapeHtml(difficultyLabel.split(' ')[0])}</span>
            </div>
            <dl class="status-meta">
                <div><dt>${t('status_together_label')}</dt><dd>📅 ${t('status_together', { n: daysTogether })}</dd></div>
                <div><dt>${t('status_trait')}</dt><dd>${traitLabel}${traitStyleHtml}</dd></div>
                <div><dt>${t('status_streak_label')}</dt><dd>🔥 ${pet.streakCurrent > 0 ? t('status_streak', { n: pet.streakCurrent }) : t('status_streak_none')} <span class="muted text-xs">· ${t('status_streak_longest', { n: pet.streakLongest })}</span></dd></div>
            </dl>
            ${pet.isDormant ? `<p class="alert alert--info">💤 ${t('status_dormant')}</p>` : penalty ? `<p class="alert alert--warn">⚠️ ${t('status_penalty')}</p>` : ''}
            ${statBar(t('stat_condition'), pet.condition, '')}
            <hr class="divider divider-tight" />
            <ol class="stage-track" aria-label="${escapeHtml(t('guide_life_title'))}">${stageTrack}</ol>
            ${evolutionHtml}
        </div>`;

    return c.html(renderLayout(t('nav_dashboard'), `
        <div class="stack">
            ${pet.stage === 4 ? `
            <section class="banner banner--celebrate">
                <div>
                    <h2 class="mb-025">${t('retire_banner_title', { name: escapeHtml(pet.name) })}</h2>
                    <p class="text-sm">${t('retire_banner_desc')}</p>
                </div>
                <button type="button" class="btn" data-open-dialog="dlg-retire" data-testid="retire-open-button">${t('dash_btn_retire')}</button>
            </section>` : ''}
            <section class="card card--lg">
                <div class="dash-top">
                    <div class="pet-hero">
                        <img class="pet-card-img" src="/api/card/${usernamePath}?lang=${locale}&theme=auto&v=${lastSync}-${pet.updatedAt}" alt="${escapeHtml(t('alt_pet_card', { name: pet.name }))}" width="420" height="220"/>
                        <p class="sync-status text-xs muted" title="${escapeHtml(t('dash_sync_info'))}"><span class="sync-dot" aria-hidden="true"></span> ${escapeHtml(syncText)}</p>
                    </div>
                    ${statusPanel}
                </div>

                <details id="tips" class="tips-card" open>
                    <summary class="row-between">
                        <h2 class="row tips-title"><span class="summary-arrow" aria-hidden="true">▼</span> 💡 ${t('tips_title')}</h2>
                        <a href="/guide" class="text-sm fw-600" data-testid="tips-guide-link">${t('nav_guide')} →</a>
                    </summary>
                    <ul class="tips-list">
                        ${suggestions.map((s) => `<li><span aria-hidden="true">${s.icon}</span><span>${escapeHtml(s.text)}</span></li>`).join('')}
                    </ul>
                </details>

                <details open>
                    <summary class="row-between mb-150">
                        <h2 class="row m-0"><span class="summary-arrow" aria-hidden="true">▼</span> ${t('dash_activity')}</h2>
                    </summary>
                    ${activities.length > 0
                        ? `<ul class="activity-list">${activities.map(renderActivity).join('')}</ul>`
                        : `
                        <div class="empty-state">
                            <h3>${pet.stage === 0 ? t('empty_egg_title') : t('empty_title')}</h3>
                            <p class="muted text-sm">${t('empty_desc')}</p>
                            <ol class="empty-steps">
                                <li><span aria-hidden="true">📦</span> ${t('empty_step_push')} <span class="reward-chip">+${REWARDS.push.xp} XP</span></li>
                                <li><span aria-hidden="true">🔀</span> ${t('empty_step_pr')} <span class="reward-chip">+${REWARDS.prOpened.xp} XP</span></li>
                                <li><span aria-hidden="true">🎫</span> ${t('empty_step_issue')} <span class="reward-chip">+${REWARDS.issueClosed.xp} XP</span></li>
                            </ol>
                            ${user.allowPrivateRepos ? '' : `<p class="muted text-xs">🔒 ${t('empty_private_hint')}</p>`}
                            <a href="/guide" class="btn btn-ghost btn-sm mt-100" data-testid="activity-empty-guide-link">${t('empty_cta')} →</a>
                        </div>`}
                </details>

                <hr class="divider" />

                <h3>${t('dash_share_title')}</h3>
                <p class="muted text-sm">${t('dash_share_desc')}</p>
                <div class="share-grid" id="share"
                    data-card-base="${escapeHtml(`${origin}/api/card/${usernamePath}`)}"
                    data-dashboard-url="${escapeHtml(`${origin}/dashboard`)}"
                    data-copied="${escapeHtml(t('dash_copied'))}"
                    data-copy-failed="${escapeHtml(t('share_copy_failed'))}">
                    <div>
                        <fieldset class="seg" aria-label="${escapeHtml(t('share_format'))}">
                            <legend class="eyebrow">${t('share_format')}</legend>
                            <label><input type="radio" name="share-format" value="md" checked> Markdown</label>
                            <label><input type="radio" name="share-format" value="html"> HTML</label>
                        </fieldset>
                        <fieldset class="seg">
                            <legend class="eyebrow">${t('share_theme')}</legend>
                            <label><input type="radio" name="share-theme" value="auto" checked> ${t('share_theme_auto')}</label>
                            <label><input type="radio" name="share-theme" value="light"> ${t('share_theme_light')}</label>
                            <label><input type="radio" name="share-theme" value="dark"> ${t('share_theme_dark')}</label>
                        </fieldset>
                        <fieldset class="seg">
                            <legend class="eyebrow">${t('share_lang')}</legend>
                            <label><input type="radio" name="share-lang" value="en" ${locale === 'en' ? 'checked' : ''}> English</label>
                            <label><input type="radio" name="share-lang" value="ko" ${locale === 'ko' ? 'checked' : ''}> 한국어</label>
                        </fieldset>
                        <div class="snippet-box">
                            <pre class="code-snippet" id="snippet" tabindex="0"></pre>
                            <button type="button" class="btn btn-sm snippet-copy" id="copy-btn" data-testid="share-copy-button">📋 ${t('share_copy')}</button>
                        </div>
                        <p id="copy-msg" class="text-xs copy-msg" role="status" aria-live="polite"></p>
                    </div>
                    <figure class="share-preview">
                        <figcaption class="eyebrow">${t('share_preview')}</figcaption>
                        <img id="share-preview-img" src="/api/card/${usernamePath}?lang=${locale}&theme=auto&v=${lastSync}-${pet.updatedAt}" alt="" width="420" height="220" loading="lazy" />
                    </figure>
                </div>

                <details>
                    <summary class="summary-link">${t('dash_how_to')}</summary>
                    <div class="guide-steps">
                        <div class="guide-step"><div class="step-number">1</div><p class="text-sm">${t('dash_step1')}</p></div>
                        <div class="guide-step"><div class="step-number">2</div><p class="text-sm">${t('dash_step2')}</p></div>
                        <div class="guide-step"><div class="step-number">3</div><p class="text-sm">${t('dash_step3')}</p></div>
                    </div>
                </details>
            </section>

            <section class="card card--soft">
                <h2>${t('dash_settings_title')}</h2>
                <div class="panel row-between">
                    <div>
                        <h3 class="mb-025">${t('dash_private_repo')}</h3>
                        <p class="muted text-sm mb-075" data-testid="settings-private-description">${t('dash_private_desc')}</p>
                        <span class="badge ${user.allowPrivateRepos ? 'badge--on' : 'badge--off'}">
                            <span class="badge-dot"></span>
                            ${user.allowPrivateRepos ? t('dash_private_status_on') : t('dash_private_status_off')}
                        </span>
                    </div>
                    ${user.allowPrivateRepos ? `
                        <form action="/api/user/settings" method="POST">
                            <input type="hidden" name="allowPrivateRepos" value="false" />
                            <button type="submit" class="btn btn-ghost" data-testid="settings-private-disable-button">${t('dash_btn_private_off')}</button>
                        </form>
                    ` : `
                        <button type="button" class="btn" data-open-dialog="dlg-private" data-testid="settings-private-enable-button">${t('dash_btn_private_on')}</button>
                    `}
                </div>
            </section>

            <section class="card card--danger">
                <h2>${t('dash_danger_zone')}</h2>
                <p class="muted text-sm mb-150">${t('dash_danger_desc')}</p>
                <div class="row gap-100">
                    <button type="button" class="btn btn-danger-soft" data-open-dialog="dlg-reset" data-testid="danger-reset-button">${t('dash_btn_restart')}</button>
                    <button type="button" class="btn btn-danger" data-open-dialog="dlg-delete" data-testid="danger-delete-button">${t('dash_btn_delete')}</button>
                </div>
            </section>
        </div>

        ${renderConfirmDialog({
            id: 'dlg-private',
            title: t('modal_private_title'),
            body: `<p>${escapeHtml(t('modal_private_body'))}</p>`,
            action: '/api/user/settings',
            confirmName: 'allowPrivateRepos',
            confirmValue: 'true',
            confirmLabel: t('modal_private_confirm'),
            buttonClass: '',
            cancelLabel: t('modal_cancel'),
            testId: 'private-dialog',
        })}
        ${renderConfirmDialog({
            id: 'dlg-reset',
            title: t('modal_reset_title'),
            body: `<p>${escapeHtml(t('modal_reset_body', { name: pet.name }))}</p>`,
            action: '/api/pet/reset',
            confirmName: 'confirm',
            confirmValue: 'RESET',
            confirmLabel: t('dash_btn_restart'),
            buttonClass: 'btn-danger',
            cancelLabel: t('modal_cancel'),
            testId: 'reset-dialog',
        })}
        ${renderConfirmDialog({
            id: 'dlg-delete',
            title: t('modal_delete_title'),
            body: `<p>${t('modal_delete_body')}</p>
                <ul class="modal-list">
                    <li>${t('modal_delete_item_pet')}</li>
                    <li>${t('modal_delete_item_activity')}</li>
                    <li>${t('modal_delete_item_token')}</li>
                </ul>`,
            action: '/api/user/delete',
            confirmName: 'confirm',
            typeToConfirm: user.githubUsername,
            typeToConfirmLabel: t('modal_type_to_confirm', { text: escapeHtml(user.githubUsername) }),
            confirmLabel: t('dash_btn_delete'),
            buttonClass: 'btn-danger',
            cancelLabel: t('modal_cancel'),
            testId: 'delete-dialog',
        })}
        ${pet.stage === 4 ? renderConfirmDialog({
            id: 'dlg-retire',
            title: t('modal_retire_title', { name: escapeHtml(pet.name) }),
            body: `<p>${t('modal_retire_body')}</p>`,
            action: `/api/pet/retire?petId=${encodePathSegment(pet.petId)}`,
            confirmName: 'confirm',
            confirmValue: 'RETIRE',
            confirmLabel: t('dash_btn_retire'),
            buttonClass: '',
            cancelLabel: t('modal_cancel'),
            testId: 'retire-dialog',
        }) : ''}
    `, { username: safeUsername }, locale, 'dashboard', c.req.query('notice')));
});

/** Still image of a retired pet. Animations need a <style> block, which the page CSP refuses. */
function renderPortrait(entry: HallOfFameEntry, label: string): string {
    const renderer = new SpriteRenderer();
    const sprite = selectSprite(entry.stage, entry.trait);
    const palette = renderer.getPaletteForState(entry.trait, 'neutral', entry.petId, entry.stage);
    return `<svg class="hof-sprite" viewBox="0 0 ${sprite.width * sprite.scale} ${sprite.height * sprite.scale}" role="img" aria-label="${escapeHtml(label)}">${renderer.render({ ...sprite, animations: undefined }, palette as Record<string, string>)}</svg>`;
}

viewsRouter.get('/hall-of-fame', async (c) => {
    const db = new Database(c.env.DB);
    const user = await getAuthUser(c, db);
    const locale = getLocale(c);
    const t = getT(locale);
    if (!user) return c.redirect('/auth/login');

    const entries = await db.fetchHallOfFame(user.userId);
    const hasPet = Boolean(await db.fetchPet(user.userId));

    // Server renders UTC; the client script re-formats into the viewer's local date.
    const renderDate = (ts: number) => {
        const iso = new Date(ts * 1000).toISOString();
        return `<time class="local-full-date" datetime="${iso}">${iso.slice(0, 10)}</time>`;
    };

    const renderEntry = (e: HallOfFameEntry) => {
        const days = Math.floor(Math.max(0, e.retiredAt - e.bornAt) / 86400) + 1;
        const difficulty = t(`onboard_diff_${e.difficulty}` as 'onboard_diff_easy').split(' ')[0];
        const rows: Array<[string, string]> = [
            [t('status_together_label'), t('hof_days', { n: days })],
            [t('hof_born'), renderDate(e.bornAt)],
            [t('hof_retired'), renderDate(e.retiredAt)],
            [t('hof_xp'), `${Math.floor(e.xp)} XP`],
            [t('hof_streak'), t('hof_days', { n: e.streakLongest })],
        ];
        return `
            <li class="card hof-card" data-testid="hof-entry">
                ${renderPortrait(e, t('alt_pet_card', { name: e.name }))}
                <h2>${escapeHtml(e.name)}</h2>
                <div class="row">
                    <span class="pill">${t(`trait_${e.trait}` as 'trait_lone_coder')}</span>
                    <span class="badge badge--${e.difficulty}" title="${escapeHtml(t('hof_difficulty'))}">${escapeHtml(difficulty)}</span>
                </div>
                <dl class="status-meta">
                    ${rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}
                </dl>
            </li>`;
    };

    return c.html(renderLayout(t('nav_hall'), `
        <h1>🏆 ${t('nav_hall')}</h1>
        <p class="page-intro">${t('hof_subtitle')}</p>
        ${entries.length > 0
            ? `<ul class="hof-grid">${entries.map(renderEntry).join('')}</ul>`
            : `
            <div class="empty-state center">
                <h3>${t('hof_empty_title')}</h3>
                <p class="muted text-sm mb-100">${t('hof_empty_desc')}</p>
                <a href="${hasPet ? '/dashboard' : '/onboarding'}" class="btn btn-sm" data-testid="hof-empty-link">${hasPet ? t('nav_dashboard') : t('onboard_title')}</a>
            </div>`}
    `, { username: user.githubUsername }, locale, 'hall', c.req.query('notice')));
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
        <section class="card narrow">
            <h1>${t('onboard_title')}</h1>
            <p class="page-intro">${t('onboard_desc')}</p>
            <form action="/api/pet" method="POST">
                <label class="form-label" for="pet-name">${t('onboard_label_name')}</label>
                <input id="pet-name" name="name" placeholder="${escapeHtml(t('onboard_name_placeholder'))}" required maxlength="20" aria-describedby="pet-name-hint" autocomplete="off" class="mb-035" data-testid="onboarding-name-input"/>
                <p id="pet-name-hint" class="muted text-xs mb-150">${t('onboard_name_hint')}</p>

                <fieldset class="diff-picker">
                    <legend class="form-label">${t('onboard_label_diff')}</legend>
                    ${([
                        { key: 'easy', icon: '🌱', label: t('onboard_diff_easy'), desc: t('guide_diff_table_easy') },
                        { key: 'normal', icon: '⚖️', label: t('onboard_diff_normal'), desc: t('guide_diff_table_normal') },
                        { key: 'hard', icon: '🔥', label: t('onboard_diff_hard'), desc: t('guide_diff_table_hard') },
                    ] as const).map((d) => {
                        const [name, rest = ''] = d.label.split(' (');
                        return `
                    <label class="diff-option diff-option--${d.key}">
                        <input type="radio" name="difficulty" value="${d.key}" ${d.key === 'normal' ? 'checked' : ''} />
                        <span class="diff-option-head">
                            <span aria-hidden="true">${d.icon}</span> ${escapeHtml(name)}
                            ${d.key === 'normal' ? `<span class="diff-option-tag">${t('onboard_diff_recommended')}</span>` : ''}
                        </span>
                        <span class="diff-option-sub">${escapeHtml(rest.replace(/\)$/, ''))}</span>
                        <span class="diff-option-desc">${escapeHtml(d.desc)}</span>
                    </label>`;
                    }).join('')}
                </fieldset>

                <div class="panel mb-150">
                    <h3 class="row">🥚 ${t('onboard_hatch_title')}</h3>
                    <p class="muted text-sm">${t('onboard_hatch_desc')}</p>
                </div>

                <button type="submit" class="btn btn-block" data-testid="onboarding-submit-button">${t('onboard_btn_submit')}</button>
            </form>
        </section>
    `, { username: user.githubUsername }, locale, 'onboarding', c.req.query('notice')));
});

viewsRouter.get('/guide', async (c) => {
    const db = new Database(c.env.DB);
    const user = await getAuthUser(c, db);
    const locale = getLocale(c);
    const t = getT(locale);

    const styleLabel = (axis: 'coder' | 'collaborator' | 'explorer') => t(`style_${axis}` as 'style_coder');
    const formatReward = (r: { xp: number; axis?: 'coder' | 'collaborator' | 'explorer' }) => [
        `+${r.xp} XP`,
        r.axis ? styleLabel(r.axis) : '',
    ].filter(Boolean).join(' · ');
    const rewardRows: Array<[string, { xp: number; axis?: 'coder' | 'collaborator' | 'explorer' }, string?]> = [
        [t('action_push'), REWARDS.push],
        [t('action_pr_open'), REWARDS.prOpened],
        [t('action_pr_merge'), REWARDS.prMerged],
        [t('action_review'), REWARDS.review],
        [t('action_comment'), REWARDS.comment],
        [t('action_create_fork'), REWARDS.createFork],
        [t('action_issue_close'), REWARDS.issueClosed],
        [t('action_streak', { n: STREAK_BONUS_EVERY }), REWARDS.streak],
    ];

    const diffTiles = [
        { key: 'easy', icon: '🌱', label: t('onboard_diff_easy'), desc: t('guide_diff_table_easy') },
        { key: 'normal', icon: '⚖️', label: t('onboard_diff_normal'), desc: t('guide_diff_table_normal') },
        { key: 'hard', icon: '🔥', label: t('onboard_diff_hard'), desc: t('guide_diff_table_hard') },
    ];

    return c.html(renderLayout(t('nav_guide'), `
        <h1>${t('guide_title')}</h1>
        <p class="page-intro">${t('guide_subtitle')}</p>

        <div class="stack">
            <section class="card">
                <h2>${t('guide_stats_title')}</h2>
                <div class="grid-2 mt-100">
                    <div><h3>${t('stat_condition')}</h3><p class="muted">${t('guide_condition_desc', { c: CONDITION_PER_ACTIVITY, t: CONDITION_PENALTY_THRESHOLD })}</p></div>
                    <div><h3>${t('guide_xp')}</h3><p class="muted">${t('guide_xp_desc')}</p></div>
                </div>
            </section>

            <section class="card">
                <h2>${t('guide_diff_title')}</h2>
                <p class="muted mb-150">${t('guide_diff_desc')}</p>
                <div class="grid-auto">
                    ${diffTiles.map((d) => `
                    <div class="diff-tile diff-tile--${d.key}">
                        <div class="diff-tile-title"><span aria-hidden="true" class="icon-lg">${d.icon}</span> ${escapeHtml(d.label.split(' ')[0])}</div>
                        <div class="diff-tile-desc">${d.desc}</div>
                    </div>`).join('')}
                </div>
            </section>

            <section class="card">
                <h2>${t('guide_table_title')}</h2>
                <p class="muted mb-150">${t('guide_table_desc')}</p>
                <div class="table-wrap">
                    <table class="table">
                        <thead><tr><th>${t('guide_action')}</th><th>${t('guide_bonus')}</th></tr></thead>
                        <tbody>
                            ${rewardRows.map(([label, r, note]) => `
                            <tr>
                                <td>${label}${note ? `<div class="text-xs muted">${note}</div>` : ''}</td>
                                <td class="reward">${formatReward(r)}</td>
                            </tr>`).join('')}
                        </tbody>
                    </table>
                </div>
                <p class="muted text-xs mt-100">${t('guide_table_note', { t: CONDITION_PENALTY_THRESHOLD })}</p>
            </section>

            <section class="card">
                <h2>${t('guide_life_title')}</h2>
                <div class="mt-100">
                    ${[0, 1, 2, 3, 4].map((i) => `
                    <div class="guide-step">
                        <div class="step-number">${i}</div>
                        <div>
                            <strong>${stageName(t, i)}</strong>
                            <p class="muted text-sm">${t(`stage${i}_desc` as 'stage0_desc')}</p>
                        </div>
                    </div>`).join('')}
                </div>
            </section>
        </div>
    `, user ? { username: user.githubUsername } : undefined, locale, 'guide', c.req.query('notice')));
});
