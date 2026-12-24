# GitChi Design System

GitChi is a friendly, game-like companion for developers. The UI is a calm,
white (or near-black) canvas with a single warm brand colour — **GitChi Coral**
(`#ff385c`) — used for primary actions, XP, and progress. Pixel-art pets carry
the personality, so chrome stays quiet: soft radii, hairline borders, and
generous whitespace.

All tokens and component classes live in `src/shared/style.ts`
(`SHARED_STYLE`). Pages should compose these classes instead of writing inline
styles; inline `style=""` is reserved for one-off spacing.

---

## Tokens

Tokens are CSS custom properties on `:root`. Dark mode overrides the same
names under `@media (prefers-color-scheme: dark)`, so components never need
theme-specific rules.

### Surfaces & text

| Token | Light | Dark | Use |
|---|---|---|---|
| `--canvas` | `#ffffff` | `#121212` | Page background, inputs |
| `--surface-raised` | `#ffffff` | `#18181a` | Cards, dialogs |
| `--surface-soft` | `#f7f7f7` | `#1c1c1e` | Panels, list rows, code |
| `--surface-strong` | `#f2f2f2` | `#26262a` | Pressed / hover fills |
| `--ink` | `#222222` | `#f2f2f2` | Headings, primary text |
| `--body` | `#3f3f3f` | `#d4d4d4` | Body copy |
| `--muted` | `#6a6a6a` | `#a0a0a0` | Secondary text, captions |
| `--hairline` | `#dddddd` | `#333336` | Borders, dividers |
| `--hairline-soft` | `#ebebeb` | `#2a2a2d` | Low-emphasis card borders |

### Brand & semantic

| Token | Light | Dark | Use |
|---|---|---|---|
| `--primary` | `#ff385c` | `#ff5a76` | Primary buttons, XP, progress |
| `--primary-active` | `#e00b41` | `#ff385c` | Primary hover/pressed |
| `--success` (+`-soft`) | `#0f9d58` | `#34d399` | Easy difficulty, healthy stats, "on" |
| `--warning` (+`-soft`) | `#d97706` | `#fbbf24` | Mid stats, penalties, tips |
| `--danger` (+`-soft`, `-line`) | `#c13515` | `#f87171` | Hard difficulty, low stats, destructive actions |
| `--info` (+`-soft`) | `#2563eb` | `#60a5fa` | Normal difficulty, dormant notices |
| `--neutral` (+`-soft`) | `#64748b` | `#94a3b8` | "Off" states |

### Stats

| Token | Use |
|---|---|
| `--stat-food` | Condition deltas |
| `--stat-happy` | (unused, kept for old markup) |
| `--stat-xp` | XP deltas (= `--primary`) |
| `--track` | Empty part of meters |

Meters colour by value: **≥70** `--success`, **40–69** `--warning`,
**<40** `--danger`. These thresholds match the pet card SVG and the penalty
rules (`PENALTY_THRESHOLD` in `src/pet/rewards.ts`).

### Shape & elevation

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | 8px | Buttons, inputs, code |
| `--radius-md` | 12px | Panels, list rows, tiles |
| `--radius-lg` | 14px | Cards, pet card image |
| `--radius-full` | 999px | Badges, pills, meters |
| `--shadow` | layered soft shadow | Card hover, pet card image |

### Typography

Inter (400–800) with system fallbacks. Hierarchy is set by weight more than
size:

- `h1` 2rem / 700 (1.5rem on mobile)
- `h2` 1.25rem / 600 — section titles
- `h3` 1.05rem / 600 — card sub-titles
- `.lead` 1.25rem muted — hero subtitle
- `.text-sm` 0.9rem, `.text-xs` 0.8rem, `.muted`
- `.eyebrow` 0.8rem / 600 uppercase, letter-spaced — field group labels

---

## Components

| Class | Description |
|---|---|
| `.card` | Base container. Variants: `--soft`, `--plain`, `--hero`, `--lg`, `--danger` |
| `.panel` | Inset soft surface inside a card (settings rows, hints) |
| `.banner--celebrate` | Gradient call-out (e.g. Elder → Retire) |
| `.btn` | Primary. Modifiers: `-secondary`, `-ghost`, `-danger`, `-danger-soft`, `-sm`, `-block`, `.btn-icon` |
| `.badge` | Pill with border in `currentColor`: `--easy`, `--normal`, `--hard`, `--on`, `--off` (+ `.badge-dot`) |
| `.pill` | Neutral info chip |
| `.meter` | Progress bar: `--good`, `--mid`, `--low`, `--xp`; always pair with `role="progressbar"` + aria values |
| `.stage-track` | 5-step lifecycle tracker (`.is-done`, `.is-current`) |
| `.activity-list` / `.activity-item` | Recent activity rows with `.delta-xp/-food/-happy` |
| `.tips-card` | Collapsible care tips (`<details>`), state remembered in `localStorage` |
| `.empty-state` | Dashed box with next actions + `.reward-chip` |
| `.seg` | Segmented radio group (share format/theme/language) |
| `.diff-option` | Selectable difficulty card (onboarding) |
| `.diff-tile` | Static difficulty tile (guide) |
| `.hof-grid` / `.hof-card` | Retired pets with a still sprite (`/hall-of-fame`) |
| `dialog.modal` | Confirmation dialog rendered by `renderConfirmDialog()` |
| `.toast` | Post-redirect feedback; driven by whitelisted `?notice=` keys |
| `.table` | Simple bordered table, wrap in `.table-wrap` for overflow |
| `.code-snippet` | Monospace block in brand colour |

### Interaction rules

- **Destructive actions** always go through `dialog.modal`. Account deletion
  requires typing the GitHub username; the server re-checks it.
- **Every form action** redirects with a `?notice=` key so the user gets a
  toast. Add new keys to `NOTICES` in `style.ts` and to `i18n.ts`.
- **Focus**: all interactive elements get a 2px `--ink` `:focus-visible`
  ring. Custom controls (segmented radios, difficulty cards) keep the native
  input focusable and style the label with `:has(input:focus-visible)`.
- **Copy**: user-visible text lives in `src/shared/i18n.ts` (ko/en). Never
  hard-code strings in views; use `t(key, vars)` for interpolation.
- **Numbers shown to users** (rewards, thresholds) must come from
  `src/pet/rewards.ts` / `EVOLUTION_THRESHOLDS`, not literals.

---

## Pet card SVG

`GET /api/card/:username` renders a 420×220 SVG
(`src/card/renderer.ts`).

| Param | Values | Default |
|---|---|---|
| `theme` | `light`, `dark`, `auto` (follows viewer's OS via `prefers-color-scheme`) | `light` |
| `lang` | `en`, `ko` | `en` |

Layout: logo top-left, sprite on the left; name, level · difficulty and a
state icon/label on the right; a condition meter with value;
XP progress toward the next evolution; trait in the footer. Card colours are
CSS variables inside the SVG so themes only swap the variable block.

---

## Responsive behaviour

| Breakpoint | Changes |
|---|---|
| ≤ 960px | Header padding shrinks; dashboard card + status panel stack; share preview moves below the snippet |
| ≤ 768px | 64px single-row header with short language label (`KO`/`EN`); `.grid-2` → 1 column; card padding 1.25rem; activity rows stack deltas under the title; buttons may wrap |
| ≤ 420px | Guide link hidden from the header (still reachable from the tips card on the dashboard); tighter header spacing. The Hall of Fame link shows only its 🏆 icon from 768px down |

The layout must never scroll horizontally at 360px+.
