import { Pet } from '../shared/types';
import { Locale } from '../shared/i18n';
import { EVOLUTION_THRESHOLDS } from './evolution';

/**
 * Builds short, state-aware tips telling the user how to raise
 * fullness/happiness or reach the next evolution stage.
 */
export interface Suggestion {
    icon: string;
    text: string;
}

const MESSAGES = {
    ko: {
        dormant: '펫이 잠들어 있어요. 아무 GitHub 활동이나 하면 다시 깨어납니다.',
        penalty: '포만감이 40 미만이거나 행복도가 30 미만이면 XP 획득량이 절반으로 줄어요. 먼저 상태를 회복시켜 주세요.',
        hungerLow: '포만감이 낮아요({n}). 커밋을 Push하면 +15, 20자 이상 커밋 메시지를 쓰면 +5가 더해져요.',
        hungerMid: '포만감 {n}. PR을 머지하면 포만감 +15를 얻을 수 있어요.',
        happyLow: '행복도가 낮아요({n}). PR 리뷰나 이슈/PR 코멘트로 +20, PR 머지로 +30을 얻어요.',
        happyMid: '행복도 {n}. 새 저장소를 만들거나 이슈를 닫으면 +15를 얻어요.',
        xpNeeded: '다음 진화까지 {n} XP 남았어요. 커밋 메시지에 test/fix를 넣으면 Push당 XP가 늘어나요.',
        multiRepo: '한 번의 동기화 사이에 2개 이상의 저장소에서 Push하면 추가 보너스(+20 XP)를 받아요.',
        daysNeeded: 'XP는 충분해요! {n}일 더 지나면 진화할 수 있어요. 그동안 상태를 잘 유지해 주세요.',
        bothNeeded: '진화까지 {n}일, {x} XP가 더 필요해요.',
        ready: '진화 조건을 모두 채웠어요! 다음 동기화(최대 30분) 때 진화합니다.',
        streak: '연속 {s}일째 활동 중! {n}일만 더 이어가면 스트릭 보너스(+15/+15/+30 XP)를 받아요.',
        streakStart: '매일 활동해서 5일 연속 스트릭을 달성하면 보너스를 받아요.',
        maxStage: '최종 단계에 도달했어요! 펫을 은퇴시키고 새로운 펫을 키워볼 수 있어요.',
        allGood: '상태가 아주 좋아요! 지금처럼 꾸준히 활동해 주세요.',
    },
    en: {
        dormant: 'Your pet is asleep. Any GitHub activity will wake it up.',
        penalty: 'XP gain is halved while fullness is below 40 or happiness is below 30. Restore its stats first.',
        hungerLow: 'Fullness is {n}. Each push gives +15, plus +5 for commit messages over 20 characters.',
        hungerMid: 'Fullness {n}. Merging a PR gives +15 fullness.',
        happyLow: 'Happiness is {n}. Reviews or issue/PR comments give +20, merging a PR gives +30.',
        happyMid: 'Happiness {n}. Creating a repo or closing an issue gives +15.',
        xpNeeded: '{n} XP to the next evolution. Mention test/fix in commit messages for more XP per push.',
        multiRepo: 'Pushing to 2+ repositories between syncs grants a bonus (+20 XP).',
        daysNeeded: 'Enough XP! Your pet can evolve in {n} more day(s). Keep its stats up meanwhile.',
        bothNeeded: '{n} more day(s) and {x} more XP until the next evolution.',
        ready: 'All evolution conditions met! It will evolve on the next sync (within 30 min).',
        streak: '{s}-day streak! Keep going {n} more day(s) for a streak bonus (+15/+15/+30 XP).',
        streakStart: 'Code every day to hit a 5-day streak and earn a bonus.',
        maxStage: 'Final stage reached! You can retire your pet and raise a new one.',
        allGood: 'Your pet is doing great! Keep up the steady activity.',
    },
} as const;

const fill = (msg: string, vars: Record<string, number>) =>
    msg.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

export function buildSuggestions(pet: Pet, locale: Locale, now = Math.floor(Date.now() / 1000)): Suggestion[] {
    const m = MESSAGES[locale] ?? MESSAGES.en;
    const tips: Suggestion[] = [];
    const hunger = Math.round(pet.hunger);
    const happiness = Math.round(pet.happiness);

    if (pet.isDormant) tips.push({ icon: '💤', text: m.dormant });

    // Care tips
    if (hunger < 40 || happiness < 30) tips.push({ icon: '⚠️', text: m.penalty });
    if (hunger < 40) tips.push({ icon: '🍖', text: fill(m.hungerLow, { n: hunger }) });
    if (happiness < 30) tips.push({ icon: '💬', text: fill(m.happyLow, { n: happiness }) });
    if (hunger >= 40 && hunger < 70) tips.push({ icon: '🍖', text: fill(m.hungerMid, { n: hunger }) });
    if (happiness >= 30 && happiness < 70) tips.push({ icon: '😊', text: fill(m.happyMid, { n: happiness }) });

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
                tips.push({ icon: '📦', text: m.multiRepo });
            } else if (xpLeft > 0) {
                tips.push({ icon: '⭐', text: fill(m.xpNeeded, { n: xpLeft }) });
                tips.push({ icon: '📦', text: m.multiRepo });
            } else if (daysLeft > 0) {
                tips.push({ icon: '⏳', text: fill(m.daysNeeded, { n: daysLeft }) });
            } else {
                tips.push({ icon: '✨', text: m.ready });
            }
        }

        if (pet.streakCurrent > 0) {
            const toBonus = 5 - (pet.streakCurrent % 5);
            tips.push({ icon: '🔥', text: fill(m.streak, { s: pet.streakCurrent, n: toBonus }) });
        } else {
            tips.push({ icon: '🔥', text: m.streakStart });
        }
    }

    if (tips.length === 0) tips.push({ icon: '🌟', text: m.allGood });
    return tips.slice(0, 4);
}
