import type { Catalog, LockedDay, LockedSlot } from './content';
import { slotInfo } from './dayPlans';

// How much someone wants to choose at the gym (Jason, 2026-12-28: "Freedom to
// Structured Scale"). A day is written once, as Balanced, and the other two
// levels are worked out from it: a slot keeps its place, sets, reps and rest,
// and only what it holds changes. Program preview only, for now: the app
// doesn't ask yet, and nothing is saved at another level.

export type Level = 'freedom' | 'balanced' | 'structure';

export const LEVELS: { value: Level; label: string; example: string }[] = [
  { value: 'freedom', label: 'Most freedom', example: 'We say chest. They pick any chest exercise.' },
  { value: 'balanced', label: 'Balanced', example: 'We say upper chest. They pick the exercise.' },
  { value: 'structure', label: 'Most structure', example: 'We say incline press. They pick the version.' },
];

/** Whole groups at Most freedom. Back and legs keep their muscles: a "Legs" day could end up all quads. */
const WHOLE = ['chest', 'shoulders', 'biceps', 'triceps', 'forearms', 'core'];

/** A pull day keeps its Rear Delt: as "Shoulders" it could be an overhead press, and rear delts never get trained (Jason, 2026-12-28). */
const keepsMuscle = (name: string, dayType: string) => name === 'Rear Delt' && dayType.startsWith('pull');

type Rule = (at: { nth: number; count: number; rest: number; dayType: string }) => string;
const always = (key: string): Rule => () => key;
const inOrder = (...keys: string[]): Rule => ({ nth }) => keys[Math.min(nth, keys.length - 1)];

/** Most structure: a slot's muscle (by name) or whole group, to a variation.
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

/** What the slot is for: a whole group's key, or its muscle's name. */
const nameOf = (s: LockedSlot, catalog: Catalog) => s.familyKey ?? catalog.musclesById.get(s.muscleId ?? '')?.name ?? '';

/** The day as someone at this level gets it. A variation goes by its own name in the catalog, as in the app. */
export function atLevel(day: LockedDay, level: Level, catalog: Catalog): LockedDay {
  if (level === 'balanced') return day;
  const names = day.slots.map((s) => nameOf(s, catalog));
  return {
    ...day,
    slots: day.slots.map((s, i) => {
      const group = slotInfo(s, catalog).group;
      const key =
        level === 'freedom'
          ? group && WHOLE.includes(group) && !keepsMuscle(names[i], day.dayType ?? '') && `group.${group}`
          : VARIATION[names[i]]?.({
              nth: names.slice(0, i).filter((n) => n === names[i]).length,
              count: names.filter((n) => n === names[i]).length,
              rest: s.rest,
              dayType: day.dayType ?? '',
            });
      // A variation that's gone or switched off leaves the slot as it was.
      if (!key || key === s.familyKey || (level === 'structure' && catalog.familiesByKey.get(key)?.enabled !== true)) return s;
      const slot = { familyKey: key, muscleId: null };
      return { ...s, ...slot, label: slotInfo(slot, catalog).name, group, kind: 'variation', muscle: level === 'freedom' ? group! : (s.muscleId ?? s.muscle) };
    }),
  };
}
