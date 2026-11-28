import { Pet, PetStage } from '../shared/types';
import { SpriteRenderer } from './sprite-renderer';
import { PixelMap } from '../shared/pixel-map';
import { escapeHtml } from '../shared/security';

// Sprite Imports
import eggSprite from '../sprites/shared/egg.json';
import hatchlingSprite from '../sprites/shared/hatchling.json';
import { traitSprites } from '../sprites';
import { EVOLUTION_THRESHOLDS } from '../pet/evolution';

/**
 * Basic SVG renderer for the Pet card.
 * Adheres to .agent/clean-code.md conventions.
 */
const CARD_TEXT = {
  en: {
    fullness: 'Fullness', happiness: 'Happiness', noPet: 'No Pet Found', nextEvo: 'Next evolution', maxStage: 'Final stage reached',
    egg: 'Egg', youngling: 'Youngling',
    states: { healthy: 'HEALTHY', hungry: 'HUNGRY', sad: 'SAD', dormant: 'ASLEEP', neutral: 'OK' },
    traits: { lone_coder: 'Lone Coder', collaborator: 'Collaborator', craftsman: 'Craftsman', architect: 'Architect', sprinter: 'Sprinter' },
    difficulty: { easy: 'EASY', normal: 'NORMAL', hard: 'HARD' },
  },
  ko: {
    fullness: '포만감', happiness: '행복도', noPet: '펫을 찾을 수 없어요', nextEvo: '다음 진화', maxStage: '최종 단계 도달',
    egg: '알', youngling: '해츨링',
    states: { healthy: '건강', hungry: '배고픔', sad: '우울', dormant: '잠듦', neutral: '보통' },
    traits: { lone_coder: '론 코더', collaborator: '협업가', craftsman: '장인', architect: '설계자', sprinter: '스프린터' },
    difficulty: { easy: '쉬움', normal: '보통', hard: '어려움' },
  },
} as const;

export type CardLocale = keyof typeof CARD_TEXT;
export type CardTheme = 'light' | 'dark' | 'auto';

const LIGHT_VARS = `--bg:#ffffff;--line:#e2e8f0;--ink:#0f172a;--sub:#475569;--meta:#64748b;--foot:#94a3b8;--track:#f1f5f9;--accent:#6366f1;--xp:#ff385c;`;
const DARK_VARS = `--bg:#0d1117;--line:#30363d;--ink:#e6edf3;--sub:#c9d1d9;--meta:#8b949e;--foot:#8b949e;--track:#21262d;--accent:#818cf8;--xp:#ff5a76;`;

/** CSS variable block for the requested theme. 'auto' follows the viewer's OS setting. */
function themeCss(theme: CardTheme): string {
  if (theme === 'dark') return `svg{${DARK_VARS}}`;
  if (theme === 'auto') return `svg{${LIGHT_VARS}} @media (prefers-color-scheme: dark){svg{${DARK_VARS}}}`;
  return `svg{${LIGHT_VARS}}`;
}

const FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans KR', sans-serif`;
const STATE_ICON = { healthy: '😊', hungry: '🍖', sad: '😢', dormant: '💤', neutral: '🙂' } as const;

export function renderPetCard(pet: Pet, dashboardUrl?: string, locale: CardLocale = 'en', theme: CardTheme = 'light'): string {
  const L = CARD_TEXT[locale] ?? CARD_TEXT.en;
  const { name, hunger, happiness, xp, difficulty, stage, trait, isDormant } = pet;
  const level = Math.floor(Math.sqrt(xp / 10));
  const safeName = escapeHtml(name);
  const safeDifficulty = escapeHtml(L.difficulty[difficulty] ?? String(difficulty).toUpperCase());
  const safeTrait = escapeHtml(trait ? (L.traits[trait] ?? trait) : (stage === 0 ? L.egg : L.youngling));
  const safeDashboardUrl = dashboardUrl ? escapeHtml(dashboardUrl) : undefined;
  const safeHunger = Math.max(0, Math.min(100, Number(hunger) || 0));
  const safeHappiness = Math.max(0, Math.min(100, Number(happiness) || 0));
  const safeXp = Math.max(0, Number(xp) || 0);

  const renderer = new SpriteRenderer();

  // 1. Determine Health State
  let state: 'healthy' | 'hungry' | 'sad' | 'dormant' | 'neutral' = 'neutral';
  if (isDormant) state = 'dormant';
  else if (safeHunger < 40) state = 'hungry';
  else if (safeHappiness < 30) state = 'sad';
  else if (safeHunger >= 70 && safeHappiness >= 70) state = 'healthy';

  const palette = renderer.getPaletteForState(trait, state, pet.petId, stage);

  // 2. Select Sprite
  let sprite: PixelMap = (eggSprite as unknown) as PixelMap;
  if (stage === 1) {
    sprite = (hatchlingSprite as unknown) as PixelMap;
  } else if (stage >= 2 && trait && traitSprites[trait]) {
    // Map stage (if > 4, cap at 4)
    const mappedStage = Math.min(stage, 4) as PetStage;
    sprite = (traitSprites[trait][mappedStage] as unknown) as PixelMap;
  }

  const spriteSvg = renderer.render(sprite, palette as any);

  const getStatColor = (val: number) => val >= 70 ? '#10b981' : val >= 40 ? '#f59e0b' : '#ef4444';

  // Progress toward the next evolution (XP part of the condition).
  const threshold = stage < 4 ? EVOLUTION_THRESHOLDS[difficulty]?.[stage] : undefined;
  const prevXp = stage > 0 ? (EVOLUTION_THRESHOLDS[difficulty]?.[stage - 1]?.xp ?? 0) : 0;
  const xpRatio = threshold
    ? Math.max(0, Math.min(1, (safeXp - prevXp) / Math.max(1, threshold.xp - prevXp)))
    : 1;
  const xpLabel = threshold
    ? `${L.nextEvo} · ${Math.floor(safeXp)}/${threshold.xp} XP`
    : `${L.maxStage} · ${Math.floor(safeXp)} XP`;
  const bar = (y: number, ratio: number, color: string) => `
          <rect y="${y}" width="180" height="10" rx="5" fill="var(--track)" />
          ${ratio > 0 ? `<rect y="${y}" width="${Math.max(10, ratio * 180).toFixed(1)}" height="10" rx="5" fill="${color}" />` : ''}`;

  const content = `
      <defs>
        <style>
          ${themeCss(theme)}
          text { font-family: ${FONT}; }
          .stat-text { font-size: 11px; font-weight: 600; fill: var(--sub); }
          .stat-num { font-size: 11px; font-weight: 700; fill: var(--sub); }
          .name-text { font-size: 22px; font-weight: 800; fill: var(--ink); }
          .meta-text { font-size: 13px; font-weight: 600; fill: var(--meta); }
          .footer-text { font-size: 10px; font-weight: 500; fill: var(--foot); }
          .state-text { font-size: 11px; font-weight: 700; fill: var(--sub); }
          .logo-text { font-family: system-ui, -apple-system, sans-serif; font-size: 22px; font-weight: 800; fill: var(--ink); letter-spacing: 0.05em; }
          .logo-text-outline { font-family: system-ui, -apple-system, sans-serif; font-size: 22px; font-weight: 800; fill: none; stroke: var(--accent); stroke-width: 1.2; letter-spacing: 0.05em; opacity: 0.9; }
        </style>
      </defs>
      <title>${safeName} · Lv.${level} · ${L.states[state]}</title>
      <rect x="0.75" y="0.75" width="418.5" height="218.5" rx="16" fill="var(--bg)" stroke="var(--line)" stroke-width="1.5" />
      <g transform="translate(20, 28)">
        <text x="0" y="0" class="logo-text-outline">GitChi</text>
        <text x="0" y="0" class="logo-text">GitChi</text>
      </g>

      <g transform="translate(20, 44)">
        ${spriteSvg}
      </g>

      <g transform="translate(200, 40)">
        <text x="0" y="0" class="name-text">${safeName}</text>
        <text x="0" y="22" class="meta-text">Lv.${level} · ${safeDifficulty}</text>
        <text x="180" y="22" class="state-text" text-anchor="end">${STATE_ICON[state]} ${L.states[state]}</text>

        <g transform="translate(0, 44)">
          <text y="0" class="stat-text">${L.fullness}</text>
          <text x="180" y="0" class="stat-num" text-anchor="end">${Math.round(safeHunger)}</text>
          ${bar(5, safeHunger / 100, getStatColor(safeHunger))}

          <text y="32" class="stat-text">${L.happiness}</text>
          <text x="180" y="32" class="stat-num" text-anchor="end">${Math.round(safeHappiness)}</text>
          ${bar(37, safeHappiness / 100, getStatColor(safeHappiness))}

          <text y="64" class="stat-text">${escapeHtml(xpLabel)}</text>
          ${bar(69, xpRatio, 'var(--xp)')}
        </g>

        <text x="0" y="168" class="footer-text">${safeTrait}</text>
      </g>
  `;

  return `
    <svg width="420" height="220" viewBox="0 0 420 220" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" role="img">
      ${safeDashboardUrl ? `<a xlink:href="${safeDashboardUrl}" target="_blank">${content}</a>` : content}
    </svg>
  `.trim();
}

/**
 * Renders a placeholder card when no pet is found.
 */
export function renderPlaceholderCard(locale: CardLocale = 'en', theme: CardTheme = 'light'): string {
  const L = CARD_TEXT[locale] ?? CARD_TEXT.en;
  return `
    <svg width="400" height="160" viewBox="0 0 400 160" xmlns="http://www.w3.org/2000/svg">
      <style>${themeCss(theme)}</style>
      <rect x="0.75" y="0.75" width="398.5" height="158.5" rx="10" fill="var(--bg)" stroke="var(--line)" stroke-width="1.5" />
      <text x="200" y="85" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="16" font-weight="600" fill="var(--meta)" text-anchor="middle">${L.noPet}</text>
    </svg>
  `.trim();
}
