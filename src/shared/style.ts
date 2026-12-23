import { Locale, TKey, getT } from './i18n';
import { escapeHtml, getSafeLocale } from './security';

/**
 * GitChi design tokens + component classes.
 * Pages should use these classes instead of inline styles so that
 * theming (light/dark) and responsive behaviour live in one place.
 */
export const SHARED_STYLE = `
:root {
  color-scheme: light;
  /* Surfaces */
  --canvas: #ffffff;
  --surface-soft: #f7f7f7;
  --surface-strong: #f2f2f2;
  --surface-raised: #ffffff;
  /* Text */
  --ink: #222222;
  --body: #3f3f3f;
  --muted: #6a6a6a;
  /* Lines */
  --hairline: #dddddd;
  --hairline-soft: #ebebeb;
  /* Brand */
  --primary: #ff385c;
  --primary-active: #e00b41;
  --on-primary: #ffffff;
  /* Semantic */
  --success: #0f9d58;
  --success-soft: rgba(15, 157, 88, 0.1);
  --warning: #d97706;
  --warning-soft: rgba(217, 119, 6, 0.1);
  --danger: #c13515;
  --danger-soft: rgba(193, 53, 21, 0.08);
  --danger-line: rgba(193, 53, 21, 0.25);
  --info: #2563eb;
  --info-soft: rgba(37, 99, 235, 0.1);
  --neutral: #64748b;
  --neutral-soft: rgba(100, 116, 139, 0.12);
  /* Stats */
  --stat-food: #e67e22;
  --stat-happy: #d4a106;
  --stat-xp: var(--primary);
  --track: #eeeeee;
  /* Shape */
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 14px;
  --radius-full: 999px;
  --shadow: rgba(0, 0, 0, 0.02) 0 0 0 1px, rgba(0, 0, 0, 0.04) 0 2px 6px, rgba(0, 0, 0, 0.1) 0 4px 8px;
}

@media (prefers-color-scheme: dark) {
  :root {
    color-scheme: dark;
    --canvas: #121212;
    --surface-soft: #1c1c1e;
    --surface-strong: #26262a;
    --surface-raised: #18181a;
    --ink: #f2f2f2;
    --body: #d4d4d4;
    --muted: #a0a0a0;
    --hairline: #333336;
    --hairline-soft: #2a2a2d;
    --primary: #ff5a76;
    --primary-active: #ff385c;
    --on-primary: #ffffff;
    --success: #34d399;
    --success-soft: rgba(52, 211, 153, 0.12);
    --warning: #fbbf24;
    --warning-soft: rgba(251, 191, 36, 0.12);
    --danger: #f87171;
    --danger-soft: rgba(248, 113, 113, 0.1);
    --danger-line: rgba(248, 113, 113, 0.3);
    --info: #60a5fa;
    --info-soft: rgba(96, 165, 250, 0.12);
    --neutral: #94a3b8;
    --neutral-soft: rgba(148, 163, 184, 0.14);
    --stat-food: #fb923c;
    --stat-happy: #facc15;
    --track: #2e2e32;
    --shadow: rgba(0, 0, 0, 0.4) 0 0 0 1px, rgba(0, 0, 0, 0.5) 0 4px 12px;
  }
  .btn-danger { color: #1a0a06; }
  .btn-danger:hover { background: #fca5a5; }
}

* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  background-color: var(--canvas);
  color: var(--ink);
  font-family: 'Inter', -apple-system, system-ui, Roboto, sans-serif;
  line-height: 1.43;
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  -webkit-font-smoothing: antialiased;
}

a { color: inherit; }

/* ---------- Header ---------- */
header {
  background: var(--canvas);
  border-bottom: 1px solid var(--hairline);
  padding: 0 5rem;
  height: 80px;
  position: sticky;
  top: 0;
  z-index: 100;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
}

.logo {
  font-size: 1.5rem;
  font-weight: 800;
  color: var(--primary);
  text-decoration: none;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  letter-spacing: -0.02em;
  white-space: nowrap;
}

nav { display: flex; gap: 2rem; align-items: center; }
nav form { display: inline; }

.nav-link {
  color: var(--ink);
  text-decoration: none;
  font-weight: 600;
  font-size: 0.9rem;
  transition: color 0.2s;
  white-space: nowrap;
}
.nav-link:hover { color: var(--muted); }
.nav-link[aria-current="page"] { text-decoration: underline; text-underline-offset: 6px; }
.lang-short { display: none; }

/* ---------- Layout ---------- */
main {
  flex: 1;
  max-width: 1080px;
  width: 100%;
  margin: 0 auto;
  padding: 4rem 1.5rem;
}

.stack { display: flex; flex-direction: column; gap: 2rem; }
.grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2rem; }
.grid-auto { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; }
.row { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
.row-between { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.center { text-align: center; }

/* ---------- Typography ---------- */
h1 { font-size: 2rem; margin-bottom: 1rem; font-weight: 700; letter-spacing: -0.02em; }
h2 { font-size: 1.25rem; color: var(--ink); margin-bottom: 1rem; font-weight: 600; }
h3 { font-size: 1.05rem; color: var(--ink); margin-bottom: 0.5rem; font-weight: 600; }
.lead { font-size: 1.25rem; color: var(--muted); max-width: 600px; margin: 0 auto 3rem; }
.muted { color: var(--muted); }
.text-sm { font-size: 0.9rem; }
.text-xs { font-size: 0.8rem; }
.eyebrow { font-size: 0.8rem; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.05em; }
.page-intro { color: var(--muted); margin-bottom: 2rem; }

/* ---------- Cards ---------- */
.card {
  background: var(--surface-raised);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-lg);
  padding: 2rem;
  transition: box-shadow 0.2s ease-in-out;
}
.card:hover { box-shadow: var(--shadow); }
.card--soft { border-color: var(--hairline-soft); }
.card--plain { border: none; }
.card--plain:hover { box-shadow: none; }
.card--hero { padding: 4rem 2rem; text-align: center; }
.card--lg { padding: 3rem; }
.card--danger { border-color: var(--danger-line); }
.card--danger h2 { color: var(--danger); font-size: 1.1rem; }

.panel {
  padding: 1.25rem;
  background: var(--surface-soft);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-md);
}

.divider { border: none; border-top: 1px solid var(--hairline); margin: 2rem 0; }

/* ---------- Buttons ---------- */
.btn {
  background: var(--primary);
  color: var(--on-primary);
  border: 1px solid transparent;
  padding: 10px 24px;
  border-radius: var(--radius-sm);
  font-weight: 600;
  font-size: 1rem;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.2s, border-color 0.2s;
  text-decoration: none;
  display: inline-block;
  text-align: center;
  line-height: 24px;
  white-space: nowrap;
}
.btn:hover { background: var(--primary-active); }
.btn-secondary { background: var(--canvas); border-color: var(--ink); color: var(--ink); }
.btn-secondary:hover { background: var(--surface-soft); }
.btn-ghost { background: transparent; border-color: var(--hairline); color: var(--ink); }
.btn-ghost:hover { background: var(--surface-soft); }
.btn-danger { background: var(--danger); color: #fff; }
.btn-danger:hover { background: #a32a0f; }
.btn-danger-soft { background: var(--danger-soft); color: var(--danger); border-color: var(--danger-line); }
.btn-danger-soft:hover { background: rgba(193, 53, 21, 0.14); }
.btn-sm { padding: 0.4rem 0.8rem; font-size: 0.9rem; line-height: 1.4; }
.btn-block { width: 100%; }
.btn:disabled { opacity: 0.5; cursor: not-allowed; }
.btn-icon {
  background: none; border: none; cursor: pointer; color: var(--muted);
  font-size: 1.25rem; line-height: 1; padding: 0.25rem; font-family: inherit;
}

/* ---------- Badges ---------- */
.badge {
  display: inline-flex; align-items: center; gap: 0.4rem;
  padding: 0.25rem 0.75rem; border-radius: var(--radius-full);
  font-size: 0.85rem; font-weight: 700; border: 1px solid currentColor; white-space: nowrap;
}
.badge--easy, .badge--on { color: var(--success); background: var(--success-soft); }
.badge--normal { color: var(--info); background: var(--info-soft); }
.badge--hard { color: var(--danger); background: var(--danger-soft); }
.badge--off { color: var(--neutral); background: var(--neutral-soft); }
.badge-dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
.pill {
  font-size: 0.8rem; color: var(--muted); background: var(--surface-soft);
  padding: 0.25rem 0.75rem; border-radius: var(--radius-full); border: 1px solid var(--hairline);
}

/* ---------- Forms ---------- */
.form-label { display: block; margin-bottom: 0.5rem; font-weight: 600; }

input, select {
  width: 100%;
  padding: 14px 12px;
  background: var(--canvas);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-sm);
  color: var(--ink);
  margin-bottom: 1.25rem;
  font-size: 1rem;
  font-family: inherit;
  outline: none;
  transition: border 0.2s;
}

input:focus, select:focus {
  border-color: var(--ink);
  box-shadow: 0 0 0 1px var(--ink);
}

a:focus-visible, button:focus-visible, summary:focus-visible, .code-snippet:focus-visible {
  outline: 2px solid var(--ink);
  outline-offset: 2px;
  border-radius: 6px;
}

details > summary { list-style: none; cursor: pointer; }
details > summary::-webkit-details-marker { display: none; }
.summary-arrow { display: inline-block; transition: transform 0.2s; transform: rotate(-90deg); font-size: 0.8em; opacity: 0.5; }
details[open] > summary .summary-arrow { transform: rotate(0deg); }
.summary-link { color: var(--muted); font-size: 0.9rem; font-weight: 600; }

/* ---------- Activity ---------- */
.activity-list { display: flex; flex-direction: column; gap: 0.75rem; }
.activity-item {
  display: flex; align-items: center; justify-content: space-between; gap: 1rem;
  padding: 1rem; background: var(--surface-soft);
  border-radius: var(--radius-md); border: 1px solid var(--hairline);
}
.activity-main { display: flex; align-items: center; gap: 1rem; min-width: 0; }
.activity-icon { font-size: 1.5rem; flex-shrink: 0; }
.activity-title { font-weight: 600; color: var(--ink); }
.activity-sub { font-size: 0.85rem; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.activity-meta { text-align: right; flex-shrink: 0; }
.activity-deltas { font-weight: 700; font-size: 0.9rem; display: flex; gap: 0.5rem; justify-content: flex-end; flex-wrap: wrap; }
.activity-time { font-size: 0.8rem; color: var(--muted); }
.delta-xp { color: var(--stat-xp); }
.delta-food { color: var(--stat-food); }
.delta-happy { color: var(--stat-happy); }

.empty-state { padding: 1.5rem; border: 1.5px dashed var(--hairline); border-radius: var(--radius-md); background: var(--surface-soft); }
.empty-steps { list-style: none; display: grid; gap: 0.5rem; margin: 1rem 0; }
.empty-steps li { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; font-size: 0.95rem; }
.reward-chip { font-size: 0.75rem; font-weight: 700; color: var(--primary); background: rgba(255, 56, 92, 0.1); padding: 0.1rem 0.5rem; border-radius: var(--radius-full); }

/* ---------- Table ---------- */
.table { width: 100%; border-collapse: collapse; font-size: 1rem; }
.table th, .table td { padding: 1rem; text-align: left; border-bottom: 1px solid var(--hairline); vertical-align: top; }
.table .reward { color: var(--primary); font-weight: 600; }
.table-wrap { overflow-x: auto; }

/* ---------- Snippet ---------- */
.code-snippet {
  background: var(--surface-soft);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-sm);
  padding: 1rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.9rem;
  color: var(--primary);
  word-break: break-all;
  margin: 1rem 0;
}

/* ---------- Steps ---------- */
.guide-step { display: flex; gap: 1rem; margin-bottom: 1.5rem; align-items: flex-start; }
.guide-steps { margin-top: 1.5rem; padding-left: 0.5rem; border-left: 2px solid var(--hairline); }
.step-number {
  border: 1px solid var(--hairline);
  color: var(--ink);
  width: 28px; height: 28px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  font-weight: 600; flex-shrink: 0; font-size: 0.9rem;
}

/* ---------- Difficulty tiles ---------- */
.diff-tile { padding: 1.25rem; border-radius: var(--radius-md); border: 1px solid currentColor; }
.diff-tile--easy { color: var(--success); background: var(--success-soft); }
.diff-tile--normal { color: var(--info); background: var(--info-soft); }
.diff-tile--hard { color: var(--danger); background: var(--danger-soft); }
.diff-tile-title { font-weight: 800; margin-bottom: 0.5rem; display: flex; align-items: center; gap: 0.5rem; }
.diff-tile-desc { font-size: 0.9rem; color: var(--muted); }

/* ---------- Difficulty picker ---------- */
.diff-picker { border: none; display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 0.75rem; margin-bottom: 1.5rem; }
.diff-picker legend { grid-column: 1 / -1; }
.diff-option {
  position: relative; display: flex; flex-direction: column; gap: 0.3rem; cursor: pointer;
  padding: 1rem; border: 1.5px solid var(--hairline); border-radius: var(--radius-md); background: var(--canvas);
  transition: border-color 0.15s, box-shadow 0.15s, background 0.15s;
}
.diff-option:hover { border-color: var(--muted); }
.diff-option input { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; }
.diff-option-head { font-weight: 800; display: flex; align-items: center; gap: 0.4rem; color: var(--ink); }
.diff-option-tag { margin-left: auto; font-size: 0.7rem; font-weight: 700; padding: 0.1rem 0.5rem; border-radius: var(--radius-full); background: var(--info-soft); color: var(--info); }
.diff-option-sub { font-size: 0.85rem; font-weight: 600; color: var(--body); }
.diff-option-desc { font-size: 0.8rem; color: var(--muted); }
.diff-option--easy:has(input:checked) { border-color: var(--success); background: var(--success-soft); }
.diff-option--normal:has(input:checked) { border-color: var(--info); background: var(--info-soft); }
.diff-option--hard:has(input:checked) { border-color: var(--danger); background: var(--danger-soft); }
.diff-option:has(input:focus-visible) { outline: 2px solid var(--ink); outline-offset: 2px; }

/* ---------- Pet card image ---------- */
.pet-hero { display: flex; flex-direction: column; align-items: center; gap: 1rem; }
.pet-card-img { border-radius: var(--radius-lg); width: 100%; max-width: 420px; box-shadow: var(--shadow); }

/* ---------- Dashboard status ---------- */
.dash-top { display: grid; grid-template-columns: minmax(0, 420px) minmax(0, 1fr); gap: 2.5rem; align-items: start; margin-bottom: 2.5rem; }
.sync-status { display: inline-flex; align-items: center; gap: 0.4rem; }
.sync-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--success); box-shadow: 0 0 0 3px var(--success-soft); }
.status-meta { display: grid; gap: 0.4rem; margin-bottom: 1rem; font-size: 0.9rem; }
.status-meta > div { display: flex; gap: 0.5rem; }
.status-meta dt { color: var(--muted); min-width: 3.5rem; }
.status-meta dd { font-weight: 600; }
.stat { margin-bottom: 0.9rem; }
.stat-head { display: flex; justify-content: space-between; font-size: 0.85rem; color: var(--body); margin-bottom: 0.35rem; gap: 0.5rem; }
.meter { height: 10px; border-radius: var(--radius-full); background: var(--track); overflow: hidden; }
.meter > span { display: block; height: 100%; border-radius: inherit; transition: width 0.6s ease; }
.meter--good > span { background: var(--success); }
.meter--mid > span { background: var(--warning); }
.meter--low > span { background: var(--danger); }
.meter--xp > span { background: var(--primary); min-width: 6px; }
.alert { font-size: 0.85rem; padding: 0.6rem 0.8rem; border-radius: var(--radius-sm); margin-bottom: 1rem; border: 1px solid currentColor; }
.alert--warn { color: var(--warning); background: var(--warning-soft); }
.alert--info { color: var(--info); background: var(--info-soft); }
.evo-checks { list-style: none; display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; font-size: 0.85rem; color: var(--body); }
.evo-checks .done { color: var(--muted); }
.evo-note { font-size: 0.9rem; font-weight: 600; }
.evo-note--ready { color: var(--success); }
.stage-track { list-style: none; display: grid; grid-template-columns: repeat(5, 1fr); margin-bottom: 1.25rem; position: relative; }
.stage-track::before { content: ''; position: absolute; top: 13px; left: 10%; right: 10%; height: 2px; background: var(--hairline); }
.stage-dot { display: flex; flex-direction: column; align-items: center; gap: 0.3rem; position: relative; text-align: center; }
.stage-dot-mark { width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 0.8rem; font-weight: 700; background: var(--surface-raised); border: 2px solid var(--hairline); color: var(--muted); }
.stage-dot.is-done .stage-dot-mark { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
.stage-dot.is-current .stage-dot-mark { border-color: var(--primary); color: var(--primary); box-shadow: 0 0 0 4px rgba(255, 56, 92, 0.15); }
.stage-dot-label { font-size: 0.7rem; color: var(--muted); }
.stage-dot-date { font-size: 0.65rem; color: var(--muted); font-variant-numeric: tabular-nums; }
.stage-dot.is-current .stage-dot-label { color: var(--ink); font-weight: 700; }

/* ---------- Toast ---------- */
.toast {
  position: fixed; left: 50%; bottom: 1.5rem; transform: translateX(-50%); z-index: 300;
  display: flex; align-items: center; gap: 0.6rem; width: max-content; max-width: calc(100vw - 2rem);
  padding: 0.75rem 0.75rem 0.75rem 1rem; border-radius: var(--radius-md);
  background: var(--ink); color: var(--canvas); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
  font-size: 0.9rem; font-weight: 500; animation: toast-in 0.25s ease-out; transition: opacity 0.3s, transform 0.3s;
}
.toast .btn-icon { color: inherit; opacity: 0.7; }
.toast--error { background: var(--danger); color: #fff; }
.toast--hide { opacity: 0; transform: translate(-50%, 10px); }
@keyframes toast-in { from { opacity: 0; transform: translate(-50%, 10px); } to { opacity: 1; transform: translate(-50%, 0); } }

/* ---------- Modal ---------- */
dialog.modal {
  border: 1px solid var(--hairline); border-radius: 16px; padding: 0; margin: auto;
  width: min(460px, calc(100vw - 2rem)); background: var(--surface-raised); color: var(--ink);
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
}
dialog.modal::backdrop { background: rgba(0, 0, 0, 0.45); }
dialog.modal[open] { animation: modal-in 0.18s ease-out; }
@keyframes modal-in { from { opacity: 0; transform: translateY(8px) scale(0.98); } to { opacity: 1; transform: none; } }
.modal-body { padding: 1.5rem; }
.modal-content { color: var(--body); font-size: 0.95rem; margin-bottom: 1.25rem; }
.modal-list { margin: 0.5rem 0 0 1.25rem; display: grid; gap: 0.25rem; }
.modal-actions { display: flex; justify-content: flex-end; gap: 0.75rem; flex-wrap: wrap; }

/* ---------- Banner ---------- */
.banner { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; padding: 1.5rem 2rem; border-radius: var(--radius-lg); border: 1px solid var(--hairline); }
.banner--celebrate { background: linear-gradient(135deg, rgba(255, 56, 92, 0.12), rgba(250, 204, 21, 0.16)); border-color: rgba(255, 56, 92, 0.3); }

/* ---------- Share ---------- */
.share-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 360px); gap: 2rem; align-items: start; margin-top: 1rem; }
.seg { border: none; display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 0.9rem; }
.seg legend { width: 100%; margin-bottom: 0.4rem; }
.seg label { position: relative; cursor: pointer; }
.seg input { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; }
.seg label { padding: 0.35rem 0.8rem; border: 1px solid var(--hairline); border-radius: var(--radius-full); font-size: 0.85rem; font-weight: 600; color: var(--body); background: var(--canvas); transition: all 0.15s; }
.seg label:has(input:checked) { background: var(--ink); color: var(--canvas); border-color: var(--ink); }
.seg label:has(input:focus-visible) { outline: 2px solid var(--ink); outline-offset: 2px; }
.snippet-box { position: relative; }
.snippet-box .code-snippet { white-space: pre-wrap; padding-right: 6.5rem; margin: 0.25rem 0 0; min-height: 3.5rem; }
.snippet-copy { position: absolute; top: 0.6rem; right: 0.6rem; }
.copy-msg { color: var(--success); min-height: 1.25rem; margin: 0.5rem 0 1rem; }
.copy-msg.is-error { color: var(--danger); }
.share-preview { display: flex; flex-direction: column; gap: 0.5rem; }
.share-preview img { width: 100%; height: auto; border-radius: var(--radius-lg); background: repeating-conic-gradient(var(--surface-soft) 0 25%, var(--canvas) 0 50%) 0 0 / 16px 16px; }

/* ---------- Tips ---------- */
.tips-card { background: var(--warning-soft); border: 1px solid rgba(217, 119, 6, 0.25); border-radius: var(--radius-md); padding: 1rem 1.25rem; margin-bottom: 2.5rem; }
.tips-list { list-style: none; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 0.75rem 1.5rem; margin-top: 0.9rem; }
.tips-list li { display: flex; gap: 0.6rem; align-items: flex-start; font-size: 0.875rem; color: var(--body); line-height: 1.45; }

footer {
  text-align: center;
  padding: 3rem 1rem;
  color: var(--muted);
  font-size: 0.875rem;
  border-top: 1px solid var(--hairline);
  background: var(--canvas);
}

/* ---------- Responsive ---------- */
@media (max-width: 960px) {
  header { padding: 0 1.5rem; }
  nav { gap: 1.25rem; }
  .dash-top { grid-template-columns: 1fr; gap: 1.5rem; justify-items: center; }
  .dash-top > .status-panel { width: 100%; max-width: 560px; }
  .share-grid { grid-template-columns: 1fr; }
}

@media (max-width: 768px) {
  header { padding: 0 1rem; height: 64px; }
  .logo { font-size: 1.2rem; }
  nav { gap: 0.75rem; }
  .lang-full { display: none; }
  .lang-short { display: inline; }
  main { padding: 2rem 1rem; }
  .card, .card--lg { padding: 1.25rem; }
  .card--hero { padding: 2.5rem 1.25rem; }
  h1 { font-size: 1.5rem; }
  h2 { font-size: 1.15rem; }
  .lead { font-size: 1.05rem; margin-bottom: 2rem; }
  .grid-2 { grid-template-columns: 1fr; gap: 1rem; }
  .stack { gap: 1.25rem; }
  .table th, .table td { padding: 0.75rem 0.5rem; font-size: 0.9rem; }
  .code-snippet { padding: 0.75rem; font-size: 0.8rem; }
  .snippet-box .code-snippet { padding-right: 0.75rem; padding-bottom: 3rem; }
  .snippet-copy { top: auto; bottom: 0.6rem; }
  .activity-item { flex-direction: column; align-items: stretch; gap: 0.5rem; }
  .activity-meta { text-align: left; display: flex; justify-content: space-between; align-items: baseline; gap: 0.5rem; flex-wrap: wrap; padding-left: 2.5rem; }
  .activity-deltas { justify-content: flex-start; }
  .btn { white-space: normal; }
  .panel.row-between > form, .panel.row-between > form .btn { width: 100%; }
}

@media (max-width: 420px) {
  .nav-guide { display: none; }
}
`;

export type NavKey = 'home' | 'dashboard' | 'guide' | 'onboarding';

/** Whitelisted ?notice= keys that can be shown as a toast after a redirect. */
const NOTICES: Record<string, { key: TKey; kind: 'success' | 'error' }> = {
  private_on: { key: 'notice_private_on', kind: 'success' },
  private_off_relogin: { key: 'notice_private_off_relogin', kind: 'success' },
  pet_created: { key: 'notice_pet_created', kind: 'success' },
  pet_reset: { key: 'notice_pet_reset', kind: 'success' },
  pet_retired: { key: 'notice_pet_retired', kind: 'success' },
  account_deleted: { key: 'notice_account_deleted', kind: 'success' },
  logged_out: { key: 'notice_logged_out', kind: 'success' },
  err_confirm: { key: 'notice_err_confirm', kind: 'error' },
  err_name: { key: 'notice_err_name', kind: 'error' },
  err_generic: { key: 'notice_err_generic', kind: 'error' },
  err_revoke: { key: 'notice_err_revoke', kind: 'error' },
};

function renderToast(notice: string | undefined, t: ReturnType<typeof getT>): string {
  const n = notice ? NOTICES[notice] : undefined;
  if (!n) return '';
  return `
    <div id="toast" class="toast toast--${n.kind}" role="${n.kind === 'error' ? 'alert' : 'status'}">
      <span aria-hidden="true">${n.kind === 'error' ? '⚠️' : '✅'}</span>
      <span>${escapeHtml(t(n.key))}</span>
      <button type="button" class="btn-icon" aria-label="${escapeHtml(t('toast_close'))}" onclick="this.parentElement.remove()">&times;</button>
    </div>
    <script>
      (function () {
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete('notice');
          history.replaceState(null, '', url.pathname + url.search + url.hash);
        } catch (e) {}
        setTimeout(function () {
          const el = document.getElementById('toast');
          if (el) { el.classList.add('toast--hide'); setTimeout(function () { el.remove(); }, 300); }
        }, ${n.kind === 'error' ? 8000 : 5000});
      })();
    </script>`;
}

export function renderLayout(
  title: string,
  content: string,
  user?: { username: string },
  locale: Locale = 'ko',
  active?: NavKey,
  notice?: string,
): string {
  const safeLocale = getSafeLocale(locale);
  const t = getT(safeLocale);
  const current = (key: NavKey) => (active === key ? ' aria-current="page"' : '');
  const otherLocale = safeLocale === 'ko' ? 'en' : 'ko';

  return `
<!DOCTYPE html>
<html lang="${safeLocale}">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(title)} | GitChi</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <style>${SHARED_STYLE}</style>
</head>
<body>
    <header>
        <a href="/" class="logo">👾 GitChi</a>
        <nav aria-label="Main">
            ${user ? `<a href="/dashboard" class="nav-link"${current('dashboard')}>${t('nav_dashboard')}</a>` : ''}
            <a href="/guide" class="nav-link nav-guide"${current('guide')}>${t('nav_guide')}</a>
            <a href="/api/locale?lang=${otherLocale}" class="btn btn-secondary btn-sm" lang="${otherLocale}" aria-label="${otherLocale === 'en' ? 'Switch to English' : '한국어로 보기'}">
                🌐 <span class="lang-full">${otherLocale === 'en' ? 'English' : '한국어'}</span><span class="lang-short">${otherLocale.toUpperCase()}</span>
            </a>
            ${user ? `
                <form action="/auth/logout" method="POST">
                    <button type="submit" class="btn btn-ghost btn-sm">${t('nav_logout')}</button>
                </form>
            ` : `
                <a href="/auth/login" class="btn btn-sm">${t('nav_login')}</a>
            `}
        </nav>
    </header>
    <main>
        ${content}
    </main>
    ${renderToast(notice, t)}
    <footer>
        &copy; ${new Date().getFullYear()} GitChi Project • Powered by Cloudflare Workers &amp; D1
    </footer>
</body>
</html>
  `.trim();
}
