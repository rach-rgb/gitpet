import { Pet, PetStage } from '../shared/types';
import { SpriteRenderer } from './sprite-renderer';
import { PixelMap } from '../shared/pixel-map';
import { escapeHtml } from '../shared/security';

// Sprite Imports
import eggSprite from '../sprites/shared/egg.json';
import hatchlingSprite from '../sprites/shared/hatchling.json';
import { traitSprites } from '../sprites';

/**
 * Basic SVG renderer for the Pet card.
 * Adheres to .agent/clean-code.md conventions.
 */
const CARD_TEXT = {
  en: {
    fullness: 'Fullness', happiness: 'Happiness', noPet: 'No Pet Found',
    egg: 'Egg', youngling: 'Youngling',
    states: { healthy: 'HEALTHY', hungry: 'HUNGRY', sad: 'SAD', dormant: 'ASLEEP', neutral: 'OK' },
    traits: { lone_coder: 'Lone Coder', collaborator: 'Collaborator', craftsman: 'Craftsman', architect: 'Architect', sprinter: 'Sprinter' },
    difficulty: { easy: 'EASY', normal: 'NORMAL', hard: 'HARD' },
  },
  ko: {
    fullness: '포만감', happiness: '행복도', noPet: '펫을 찾을 수 없어요',
    egg: '알', youngling: '해츨링',
    states: { healthy: '건강', hungry: '배고픔', sad: '우울', dormant: '잠듦', neutral: '보통' },
    traits: { lone_coder: '론 코더', collaborator: '협업가', craftsman: '장인', architect: '설계자', sprinter: '스프린터' },
    difficulty: { easy: '쉬움', normal: '보통', hard: '어려움' },
  },
} as const;

export type CardLocale = keyof typeof CARD_TEXT;

export function renderPetCard(pet: Pet, dashboardUrl?: string, locale: CardLocale = 'en'): string {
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

  // Stat color calculation
  // Stat color calculation (세련된 비비드 라이트 테마 컬러)
  const getStatColor = (val: number) => val >= 70 ? '#10b981' : val >= 40 ? '#f59e0b' : '#ef4444';

  const content = `
      <defs>
        <style>
          .stat-text { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 11px; font-weight: 600; fill: #475569; }
          .name-text { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 22px; font-weight: 800; fill: #0f172a; }
          .meta-text { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 13px; font-weight: 600; fill: #64748b; }
          .footer-text { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 10px; font-weight: 500; fill: #94a3b8; }
          .logo-text { font-family: system-ui, -apple-system, sans-serif; font-size: 22px; font-weight: 800; fill: #0f172a; letter-spacing: 0.05em; }
          .logo-text-outline { font-family: system-ui, -apple-system, sans-serif; font-size: 22px; font-weight: 800; fill: none; stroke: #6366f1; stroke-width: 1.2; letter-spacing: 0.05em; opacity: 0.9; }
        </style>
      </defs>
      <rect width="420" height="220" rx="16" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.5" />
      <!-- GitChi Logo (왼쪽 상단) -->
      <g transform="translate(20, 28)">
        <text x="0" y="0" class="logo-text-outline" text-anchor="start">GitChi</text>
        <text x="0" y="0" class="logo-text" text-anchor="start">GitChi</text>
      </g>
      
      <!-- Pet Sprite (60% weight) -->
      <g transform="translate(20, 44)">
        ${spriteSvg}
      </g>
      
      <!-- Content Area (40% weight) -->
      <g transform="translate(200, 44)">
        <text x="0" y="0" class="name-text">${safeName}</text>
        <text x="0" y="25" class="meta-text">Lv.${level} / ${safeDifficulty}</text>
        
        <!-- Stats Bars -->
        <g transform="translate(0, 50)">
          <text y="0" class="stat-text">${L.fullness}</text>
          <rect y="5" width="180" height="10" rx="5" fill="#f1f5f9" />
          <rect y="5" width="${safeHunger * 1.8}" height="10" rx="5" fill="${getStatColor(safeHunger)}" />
          
          <text y="35" class="stat-text">${L.happiness}</text>
          <rect y="40" width="180" height="10" rx="5" fill="#f1f5f9" />
          <rect y="40" width="${safeHappiness * 1.8}" height="10" rx="5" fill="${getStatColor(safeHappiness)}" />
        </g>
        
        <text x="0" y="165" class="footer-text">GitChi • ${safeTrait} • ${L.states[state]} • ${safeXp} XP</text>
      </g>
  `;

  return `
    <svg width="420" height="220" viewBox="0 0 420 220" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
      ${safeDashboardUrl ? `<a xlink:href="${safeDashboardUrl}" target="_blank">${content}</a>` : content}
    </svg>
  `.trim();
}

/**
 * Renders a placeholder card when no pet is found.
 */
export function renderPlaceholderCard(locale: CardLocale = 'en'): string {
  const L = CARD_TEXT[locale] ?? CARD_TEXT.en;
  return `
    <svg width="400" height="160" viewBox="0 0 400 160" xmlns="http://www.w3.org/2000/svg">
      <rect width="400" height="160" rx="10" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.5" />
      <text x="200" y="85" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="16" font-weight="600" fill="#64748b" text-anchor="middle">${L.noPet}</text>
    </svg>
  `.trim();
}
