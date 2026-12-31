import {
  lockId, savePrograms, useCatalog, useGoals, useLockedPrograms, useSplits,
  type ContentGoal, type ContentSplit, type LockedDay, type LockedProgram, type LockedSlot,
} from '../../lib/content';
import { derive, OTHER_LEVELS, type Level } from '../../lib/freedom';
import { fromLockedSlots, isStrength, LENGTHS, strengthRule, toLockedSlots, type DaySlot, type Length } from '../../lib/slots';

// A program is one split at one length for one goal, saved whole: its days
// belong to it alone (Jason, 2026-12-30), and the app gives people exactly
// what's saved, reviewed or not. Reviewed = locked until it's unlocked.

export interface Scenario { id: string; split: ContentSplit; minutes: Length; goal: ContentGoal }
/** empty = a day has no slots yet. */
export type Status = 'reviewed' | 'open' | 'empty';
export interface ProgramSave { scenario: Scenario; days: LockedDay[]; reviewed: boolean }

/** Everything the program pages need, once it's all loaded. */
export function usePrograms() {
  const { splits, error: e1 } = useSplits();
  const { goals: allGoals, error: e2 } = useGoals();
  const { catalog, error: e3 } = useCatalog();
  const { locks, reviewed, error: e4, reload } = useLockedPrograms();
  const error = e1 ?? e2 ?? e3 ?? e4;
  if (error || !splits || !allGoals || !catalog || !locks) return { error, data: null };

  const goals = allGoals.filter((g) => g.enabled);
  const scenarioOf = (split: ContentSplit, minutes: Length, goal: ContentGoal): Scenario => ({ id: lockId(split.key, minutes, goal.goal_key), split, minutes, goal });
  const scenarios = (split: ContentSplit): Scenario[] => goals.flatMap((goal) => LENGTHS.map((minutes) => scenarioOf(split, minutes, goal)));

  /** Saved slots with today's names and body parts. */
  const named = (slots: LockedSlot[]) => toLockedSlots(fromLockedSlots(slots), catalog);

  /** The program as people get it. */
  const programOf = ({ id, split }: Scenario): LockedDay[] =>
    (locks[id] ?? split.day_assignments.map((d): LockedDay => ({ weekday: d.weekday, dayName: d.day_name, dayType: d.day_type, slots: [] }))).map(({ weekday, dayName, dayType, slots, levels }) => {
      const day: LockedDay = { weekday, dayName, dayType, slots: named(slots) };
      if (levels) day.levels = Object.fromEntries(Object.entries(levels).map(([l, v]) => [l, { ...v, slots: named(v.slots) }]));
      return day;
    });

  /** Changed at this level, so it doesn't follow Muscles there. */
  const isOwn = (day: LockedDay, level: Level) => level !== 'balanced' && !!day.levels?.[level] && !day.levels[level]!.follows;

  /** A day's slots at a level: its own, else worked out from its Muscles ones. */
  const slotsAt = ({ id }: Scenario, day: LockedDay, level: Level): LockedSlot[] => {
    if (level === 'balanced') return day.slots;
    const kept = day.levels?.[level];
    if (kept && (reviewed[id] || !kept.follows)) return kept.slots;
    return toLockedSlots(derive(fromLockedSlots(day.slots), level, day.dayType, catalog), catalog);
  };
  const daysAt = (s: Scenario, days: LockedDay[], level: Level) => days.map((d) => ({ ...d, slots: slotsAt(s, d, level) }));

  /** The program with some days' slots replaced at a level (null = follow
      Muscles again, as does a day put back to what it would be anyway). */
  const withSlots = (s: Scenario, days: LockedDay[], week: Record<number, DaySlot[] | null>, level: Level): LockedDay[] =>
    days.map((d) => {
      if (!(d.weekday in week)) return d;
      const given = week[d.weekday];
      const slots = given && toLockedSlots(given, catalog);
      if (level === 'balanced') return slots ? { ...d, slots } : d;
      const { levels, ...rest } = d;
      const { [level]: _, ...others } = levels ?? {};
      const follows: LockedDay = Object.keys(others).length ? { ...rest, levels: others } : rest;
      return !slots || sameSlots(slots, slotsAt(s, follows, level)) ? follows : { ...follows, levels: { ...others, [level]: { slots } } };
    });

  /** The days to save: a reviewed program keeps a copy of every level, so it's frozen whole; any other only its own. */
  const toSave = (s: Scenario, days: LockedDay[], review: boolean): LockedDay[] =>
    days.map((d) => {
      const levels: LockedDay['levels'] = {};
      for (const l of OTHER_LEVELS) {
        if (isOwn(d, l)) levels[l] = d.levels![l];
        else if (review) levels[l] = { slots: slotsAt(s, d, l), follows: true };
      }
      const { levels: _, ...rest } = d;
      return Object.keys(levels).length ? { ...rest, levels } : rest;
    });
  const rowOf = ({ scenario: s, days, reviewed: r }: ProgramSave): LockedProgram =>
    ({ split_key: s.split.key, minutes: s.minutes, goal_key: s.goal.goal_key, days: toSave(s, days, r), reviewed: r });

  /** Save several programs, all or none. Returns what went wrong, if anything did. */
  const save = async (list: ProgramSave[]): Promise<string | null> => {
    const { error } = await savePrograms(list.map(rowOf));
    return error ? `Couldn't save: ${error.message}` : null;
  };

  /** The programs a day copied into other days would change: at the same
      length, for every goal, each day keeping its own weekday and name. */
  const copiesOf = (from: Scenario, weekday: number, to: DayAt[]): ProgramSave[] =>
    goals.flatMap((goal) => {
      const source = programOf(scenarioOf(from.split, from.minutes, goal)).find((d) => d.weekday === weekday)!;
      return splits.filter((s) => to.some((t) => t.key === s.key)).map((split) => {
        const scenario = scenarioOf(split, from.minutes, goal);
        const days = programOf(scenario).map((d) =>
          to.some((t) => t.key === split.key && t.weekday === d.weekday) ? { ...source, weekday: d.weekday, dayName: d.dayName, dayType: d.dayType ?? source.dayType } : d);
        return { scenario, days, reviewed: !!reviewed[scenario.id] };
      });
    });

  const statusOf = (s: Scenario): Status => {
    if (reviewed[s.id]) return 'reviewed';
    const days = programOf(s);
    return days.length && days.every((d) => d.slots.length) ? 'open' : 'empty';
  };

  return { error: null, data: { splits, goals, catalog, scenarios, scenarioOf, programOf, statusOf, isOwn, daysAt, withSlots, save, rowOf, copiesOf, reviewed, reload } };
}
export type Programs = NonNullable<ReturnType<typeof usePrograms>['data']>;

/** One day of one split. */
export type DayAt = { key: string; weekday: number };
export const isDay = (a: DayAt) => (b: DayAt) => a.key === b.key && a.weekday === b.weekday;

const slotsSaid = (slots: LockedSlot[]) => slots.map((s) => [s.familyKey, s.muscleId, s.sets, s.reps, s.repsPerSet ?? null, s.rest]);
const sameSlots = (a: LockedSlot[], b: LockedSlot[]) => JSON.stringify(slotsSaid(a)) === JSON.stringify(slotsSaid(b));
/** What a program says, its own levels included, without the display extras or key order. */
export const signature = (days: LockedDay[]) =>
  JSON.stringify(days.map((d) => {
    const own = OTHER_LEVELS.flatMap((l) => (d.levels?.[l] && !d.levels[l]!.follows ? [[l, slotsSaid(d.levels[l]!.slots)]] : []));
    return [d.weekday, slotsSaid(d.slots), ...(own.length ? [own] : [])];
  }));

export type Week = Record<number, DaySlot[]>;
export const weekOf = (days: LockedDay[], weekdays: number[]): Week =>
  Object.fromEntries(days.filter((d) => weekdays.includes(d.weekday)).map((d) => [d.weekday, fromLockedSlots(d.slots)]));

/** One goal's days laid out slot for slot like another's, each slot keeping its
    own sets, reps and rest where the goal already has it. */
export function alignWeek(like: Week, own: Week, goalKey: string): Week {
  const id = (s: DaySlot) => `${s.familyKey ?? ''}|${s.muscleId ?? ''}`;
  return Object.fromEntries(
    Object.entries(like).map(([weekday, slots]) => {
      const pool = [...(own[Number(weekday)] ?? [])];
      return [weekday, slots.map((s, i): DaySlot => {
        const at = pool.findIndex((x) => id(x) === id(s));
        const mine = at >= 0 ? pool.splice(at, 1)[0] : null;
        const { reps, rest } = mine ?? (isStrength(goalKey) ? strengthRule(s, i) : { reps: s.reps.map(() => 10), rest: 90 });
        return { ...s, reps, rest };
      })];
    }),
  );
}
