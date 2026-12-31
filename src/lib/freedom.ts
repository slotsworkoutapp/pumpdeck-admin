import type { Catalog } from './content';
import type { DayPlan, DaySlot } from './dayPlans';

// How specific a program's slots are (Jason, 2026-12-28): Muscles, the days as
// written; Muscle Groups ("Chest", back 2026-12-30: "the ultimate freedom") or
// Movements, both worked out from them: a slot keeps its place, sets, reps and
// rest, and only what it holds changes. A day changed at one of those, shared
// or in one program, keeps its own version and stops following Muscles.
// The app asks in its New program steps and has a copy of these rules
// (slots-app generator/levels.ts): keep the two the same.

/** Saved under these keys; people see the names in LEVELS. */
export type Level = 'freedom' | 'balanced' | 'structure';
/** The ones that follow Muscles until they're changed. */
export type OtherLevel = Exclude<Level, 'balanced'>;
export const OTHER_LEVELS: readonly OtherLevel[] = ['freedom', 'structure'];
export const levelLabel = (level: Level) => LEVELS.find((l) => l.value === level)!.label;

export const LEVELS: { value: Level; label: string; example: string }[] = [
  { value: 'freedom', label: 'Muscle Groups', example: 'We say chest. They pick any chest exercise. Back and legs still name the muscle.' },
  { value: 'balanced', label: 'Muscles', example: 'We say upper chest. They pick the exercise.' },
  { value: 'structure', label: 'Movements', example: 'We say incline press. They pick the version.' },
];

type Rule = (at: { nth: number; count: number; rest: number; dayType: string }) => string;
const always = (key: string): Rule => () => key;
const inOrder = (...keys: string[]): Rule => ({ nth }) => keys[Math.min(nth, keys.length - 1)];

/** Whole groups at Muscle Groups. Back and legs keep their muscles: a "Legs" day could end up all quads. */
const WHOLE = ['chest', 'shoulders', 'biceps', 'triceps', 'forearms', 'core'];

/** At Muscle Groups: a slot to its whole group, or null to stay as it is. A
    pull day keeps its Rear Delt (as "Shoulders" it could be an overhead press,
    and rear delts never get trained, 2026-12-28), and power and plyometric
    slots stay what they are. */
function wholeGroup(s: DaySlot, dayType: string, catalog: Catalog): string | null {
  if (/^(group|power|plyo)\./.test(s.familyKey ?? '')) return null;
  const muscle = catalog.musclesById.get(s.muscleId ?? '');
  if (muscle?.name === 'Rear Delt' && dayType.startsWith('pull')) return null;
  const group = s.familyKey ? catalog.familiesByKey.get(s.familyKey)?.muscle_group_raw : muscle?.group_raw;
  return group && WHOLE.includes(group) ? `group.${group}` : null;
}

/** At Movements: a slot's muscle (by name) or whole group, to a variation.
    `nth` is which one of that muscle's slots it is in the day, from 0. What
    isn't here stays as it is: no variations (biceps don't need them, says
    Jason; forearms, calves, inner and outer thighs) or none worth naming (upper and lower abs share
    one, obliques have four with two exercises each). */
const VARIATION: Record<string, Rule> = {
  'Mid Chest': ({ nth, rest }) => (nth > 0 || rest < 120 ? 'chest.fly' : 'chest.flat_press'),
  'Upper Chest': always('chest.incline_press'),
  'Lower Chest': always('chest.decline_press'),
  'group.chest': ({ dayType }) => (dayType.endsWith('_b') ? 'chest.incline_press' : 'chest.flat_press'),
  Lats: inOrder('back.vertical_pull', 'back.pullover'),
  'Upper Back': always('back.row'),
  Traps: always('back.shrug'),
  'Lower Back': always('back.back_extension'),
  'Front Delt': inOrder('shoulders.overhead_press', 'shoulders.front_raise'),
  'Side Delt': always('shoulders.lateral_raise'),
  'Rear Delt': always('shoulders.reverse_fly'),
  'group.shoulders': always('shoulders.overhead_press'),
  'Triceps Long Head': always('triceps.extension'),
  // Two in a day: the heavier press first.
  'Triceps Lateral Head': ({ nth, count }) => (count > 1 && nth === 0 ? 'triceps.compound_press' : 'triceps.pushdown'),
  'group.triceps': always('triceps.pushdown'),
  // Leg Extension has only one exercise, so there'd be nothing to choose.
  Quadriceps: inOrder('legs.squat', 'legs.lunge'),
  Hamstrings: inOrder('legs.rdl', 'legs.leg_curl'),
  Glutes: always('legs.glute_thrust'),
  'group.core': inOrder('core.crunch', 'core.anti_extension'),
};

/** A day's slots at a level nobody has changed there, worked out from its Muscles ones. A variation goes by its own name in the catalog, as in the app. */
export function derive(slots: DaySlot[], level: Level, dayType: string | null, catalog: Catalog): DaySlot[] {
  if (level === 'balanced') return slots;
  if (level === 'freedom') {
    return slots.map((s) => {
      const key = wholeGroup(s, dayType ?? '', catalog);
      return key ? { ...s, familyKey: key, muscleId: null } : s;
    });
  }
  /** What each is for: a whole group's key, or its muscle's name. */
  const names = slots.map((s) => s.familyKey ?? catalog.musclesById.get(s.muscleId ?? '')?.name ?? '');
  return slots.map((s, i) => {
    const key = VARIATION[names[i]]?.({
      nth: names.slice(0, i).filter((n) => n === names[i]).length,
      count: names.filter((n) => n === names[i]).length,
      rest: s.rest,
      dayType: dayType ?? '',
    });
    // A variation that's gone or switched off leaves the slot as it was.
    if (!key || key === s.familyKey || catalog.familiesByKey.get(key)?.enabled !== true) return s;
    return { ...s, familyKey: key, muscleId: null };
  });
}

/** A shared day's slots at a level: its own there, if it was changed, else worked out. */
export const planSlots = (plan: Pick<DayPlan, 'day_type' | 'slots' | 'levels'>, level: Level, catalog: Catalog): DaySlot[] =>
  (level !== 'balanced' && plan.levels?.[level]) || derive(plan.slots, level, plan.day_type, catalog);

/** The day with new slots at a level. Back to what it would be anyway, and it follows Muscles again. */
export function withPlanSlots(plan: DayPlan, level: Level, slots: DaySlot[] | null, catalog: Catalog): DayPlan {
  if (level === 'balanced') return slots ? { ...plan, slots } : plan;
  const { levels, ...rest } = plan;
  const { [level]: _, ...others } = levels ?? {};
  const follows = !slots || JSON.stringify(slots) === JSON.stringify(derive(plan.slots, level, plan.day_type, catalog));
  const next = follows ? others : { ...others, [level]: slots };
  return Object.keys(next).length ? { ...rest, levels: next } : rest;
}
