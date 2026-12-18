import { Pet } from '../shared/types';
import { Locale } from '../shared/i18n';
import { EVOLUTION_THRESHOLDS } from './evolution';
import { CONDITION_PENALTY_THRESHOLD, CONDITION_PER_ACTIVITY, REWARDS, STREAK_BONUS_EVERY } from './rewards';

/**
 * Builds short, state-aware tips telling the user how to raise
 * condition or reach the next evolution stage.
 */
export interface Suggestion {
    icon: string;
    text: string;
}

const MESSAGES = {
    ko: {
        dormant: '펫이 잠들어 있어요. 아무 GitHub 활동이나 하면 다시 깨어납니다.',
        penalty: '컨디션이 {t} 미만이면 XP 획득량이 절반으로 줄어요. 활동 한 번마다 컨디션이 +{c} 회복돼요.',
        conditionLow: '컨디션이 낮아요({n}). Push, PR, 리뷰 등 아무 활동이나 하면 +{c}씩 회복돼요.',
        conditionMid: '컨디션 {n}. 오늘 활동 한 번이면 +{c} 회복돼요.',
        xpNeeded: '다음 진화까지 {n} XP 남았어요. PR 머지는 +{m} XP로 가장 커요.',
        daysNeeded: 'XP는 충분해요! {n}일 더 지나면 진화할 수 있어요. 그동안 컨디션을 잘 유지해 주세요.',
        bothNeeded: '진화까지 {n}일, {x} XP가 더 필요해요.',
        ready: '진화 조건을 모두 채웠어요! 다음 동기화(최대 30분) 때 진화합니다.',
        streak: '연속 {s}일째 활동 중! {n}일만 더 이어가면 스트릭 보너스(+{b} XP)를 받아요.',
        streakStart: '매일 활동해서 {e}일 연속 스트릭을 달성하면 보너스 XP를 받아요.',
        maxStage: '최종 단계에 도달했어요! 펫을 은퇴시키고 새로운 펫을 키워볼 수 있어요.',
        allGood: '상태가 아주 좋아요! 지금처럼 꾸준히 활동해 주세요.',
    },
    en: {
        dormant: 'Your pet is asleep. Any GitHub activity will wake it up.',
        penalty: 'XP gain is halved while condition is below {t}. Each activity restores +{c} condition.',
        conditionLow: 'Condition is {n}. Any activity (push, PR, review...) restores +{c} each.',
        conditionMid: 'Condition {n}. One activity today restores +{c}.',
        xpNeeded: '{n} XP to the next evolution. Merging a PR gives the most (+{m} XP).',
        daysNeeded: 'Enough XP! Your pet can evolve in {n} more day(s). Keep its condition up meanwhile.',
        bothNeeded: '{n} more day(s) and {x} more XP until the next evolution.',
        ready: 'All evolution conditions met! It will evolve on the next sync (within 30 min).',
        streak: '{s}-day streak! Keep going {n} more day(s) for a streak bonus (+{b} XP).',
        streakStart: 'Be active {e} days in a row to earn bonus XP.',
        maxStage: 'Final stage reached! You can retire your pet and raise a new one.',
        allGood: 'Your pet is doing great! Keep up the steady activity.',
    },
} as const;

const fill = (msg: string, vars: Record<string, number>) =>
    msg.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

export function buildSuggestions(pet: Pet, locale: Locale, now = Math.floor(Date.now() / 1000)): Suggestion[] {
    const m = MESSAGES[locale] ?? MESSAGES.en;
    const tips: Suggestion[] = [];
    const condition = Math.round(pet.condition);
    const base = { t: CONDITION_PENALTY_THRESHOLD, c: CONDITION_PER_ACTIVITY, m: REWARDS.prMerged.xp, b: REWARDS.streak.xp, e: STREAK_BONUS_EVERY };

    if (pet.isDormant) tips.push({ icon: '💤', text: m.dormant });

    // Care tips
    if (condition < CONDITION_PENALTY_THRESHOLD) {
        tips.push({ icon: '⚠️', text: fill(m.penalty, base) });
        tips.push({ icon: '🍖', text: fill(m.conditionLow, { ...base, n: condition }) });
    } else if (condition < 70) {
        tips.push({ icon: '🍖', text: fill(m.conditionMid, { ...base, n: condition }) });
    }

    // Level-up tips
    if (pet.stage >= 4) {
        tips.push({ icon: '🏆', text: m.maxStage });
    } else {
        const threshold = EVOLUTION_THRESHOLDS[pet.difficulty]?.[pet.stage];
        if (threshold) {
            const xpLeft = Math.max(0, Math.ceil(threshold.xp - pet.xp));
            const daysLeft = Math.max(0, Math.ceil(threshold.days - (now - pet.bornAt) / 86400));
            if (xpLeft > 0 && daysLeft > 0) {
                tips.push({ icon: '⭐', text: fill(m.bothNeeded, { n: daysLeft, x: xpLeft }) });
            } else if (xpLeft > 0) {
                tips.push({ icon: '⭐', text: fill(m.xpNeeded, { ...base, n: xpLeft }) });
            } else if (daysLeft > 0) {
                tips.push({ icon: '⏳', text: fill(m.daysNeeded, { n: daysLeft }) });
            } else {
                tips.push({ icon: '✨', text: m.ready });
            }
        }

        if (pet.streakCurrent > 0) {
            const toBonus = STREAK_BONUS_EVERY - (pet.streakCurrent % STREAK_BONUS_EVERY);
            tips.push({ icon: '🔥', text: fill(m.streak, { ...base, s: pet.streakCurrent, n: toBonus }) });
        } else {
            tips.push({ icon: '🔥', text: fill(m.streakStart, base) });
        }
    }

    if (tips.length === 0) tips.push({ icon: '🌟', text: m.allGood });
    return tips.slice(0, 4);
}
