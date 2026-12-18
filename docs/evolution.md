# GitChi Evolution & Game Design

GitChi is a contribution-driven virtual pet. Evolution is designed around three activity profiles:

- Easy: weekend coding, with final growth in about 1 month when consistent.
- Normal: 3-4 development days per week, with final growth in about 2 months when consistent.
- Hard: 5-6 development days per week, with final growth in about 3 months when consistent.

## Lifecycle Stages

Pets evolve based on both **XP** and **age**. The age requirement sets the intended journey length; XP confirms that the user has stayed active enough for the selected difficulty.

| Stage | Name | Easy | Normal | Hard | Notes |
|---|---|---:|---:|---:|---|
| 0 | Egg | - | - | - | Initial state upon adoption. |
| 1 | Hatchling | 1 XP | 1 XP | 1 XP | Hatches after the first contribution. |
| 2 | Fledgling | 120 XP & 7 days | 220 XP & 14 days | 320 XP & 21 days | Trait lock point. |
| 3 | Adult | 300 XP & 18 days | 600 XP & 36 days | 900 XP & 54 days | Mature visual form. |
| 4 | Elder | 500 XP & 30 days | 1000 XP & 60 days | 1500 XP & 90 days | Final stage. Eligible for retirement. |

Only one evolution beyond hatching can occur per calendar day.

## Activity & Scoring

Three numbers, each with one rule:

- **XP** — every activity earns XP by tier (scaled by the difficulty multiplier).
- **Condition** (0–100) — every XP-earning activity restores +10; it decays over time by difficulty.
- **Style** — every activity adds +1 to one of three styles, which decide the trait.

| Event Type | Tier | XP | Style |
|---|---|---:|---|
| Push | Basic | +10 | Coding |
| Create / Fork | Basic | +10 | Exploring |
| Issue closed | Basic | +10 | Exploring |
| PR opened | Collaboration | +15 | Teamwork |
| Review / comment | Collaboration | +15 | Teamwork |
| PR merged | Achievement | +25 | Teamwork |
| 5-day streak bonus | Bonus | +30 | - |

The streak bonus gives XP only. It does not change condition or style.

## Difficulty Effects

| Difficulty | Intended User | Final Growth | XP Multiplier | Stat Decay |
|---|---|---:|---:|---:|
| Easy | Weekend coder | ~30 days | 1.2x | 10 points / 7 days |
| Normal | 3-4 days per week | ~60 days | 1.0x | 10 points / 3 days |
| Hard | 5-6 days per week | ~90 days | 0.8x | 10 points / 2 days |

If Condition drops below 40, XP gain is reduced by 50%.

## Trait Determination

The trait is determined at Stage 2 from the style activity counted before the lock. The dashboard shows the current share of each style until then.

| Style | Activities | Trait |
|---|---|---|
| Coding | Push | Lone Coder |
| Teamwork | PR opened/merged, review, comment | Collaborator |
| Exploring | Create / Fork, issue closed | Architect |

If styles tie for the highest score, GitChi chooses one deterministically from the tied styles using the user ID. If no activity exists yet, the fallback trait is Lone Coder.

Craftsman and Sprinter are no longer assigned. Pets that already locked them keep their trait and sprites.

## Dormant State

If a pet reaches 0 Condition with no new XP-gaining activity during sync, it becomes dormant. Any later XP-gaining activity wakes it up and clears the dormant timestamp.

## Technical Flow

1. GitHub activity is fetched during scheduled sync.
2. New events are converted into condition, XP, streak, and style deltas.
3. Pet stats and trait tallies are persisted.
4. Evolution is checked against the difficulty-specific threshold table.
5. Evolution is logged and a dashboard notification is created.
