import {
  lockId, saveProgram, useCatalog, useGoals, useLockedPrograms, useRecipes, useSplits,
  type Catalog, type ContentGoal, type ContentRecipe, type ContentSplit, type LockedDay, type LockedSlot,
} from '../../lib/content';
import { fromLockedSlots, isStrength, LENGTHS, slotInfo, strengthRule, toLockedSlots, useDayPlans, type DaySlot, type Length } from '../../lib/dayPlans';
import { derive, OTHER_LEVELS, planSlots, type Level } from '../../lib/freedom';
import { generateProgram, type GenDay } from '../../lib/generate';

// A program is one split at one length for one goal. Until it's saved it's put
// together here: days as written, drafts included, and the old recipe only for a
// day nobody has written yet. The app does the same (slots-app
// generator/day-plans.ts), so this is what people get. Reviewed = frozen.

export interface Scenario { id: string; split: ContentSplit; minutes: Length; goal: ContentGoal }
/** ready = every day finished; draft = every day written, some not finished. */
export type Status = 'reviewed' | 'edited' | 'ready' | 'draft' | 'none';

const toLocked = (program: GenDay[]): LockedDay[] =>
  program.map((d) => ({
    weekday: d.weekday,
    dayName: d.dayName,
    dayType: d.dayType,
    dropped: d.dropped,
    estMinutes: d.estMinutes,
    fromDay: d.fromDay,
    slots: d.slots.map((s) => ({
      familyKey: s.familyKey,
      muscleId: s.kind === 'muscle' ? s.muscle : null,
      sets: s.sets,
      reps: s.reps,
      repsPerSet: s.repsPerSet ?? null,
      rest: s.rest,
      muscle: s.muscle,
      label: s.label,
      group: s.group,
      kind: s.kind,
      slotId: s.slotId,
    })),
  }));

/** Older rows saved a whole-group slot ("group.shoulders") without its name or group. */
const repaired = (days: LockedDay[], catalog: Catalog): LockedDay[] =>
  days.map((d) => ({
    ...d,
    slots: d.slots.map((s) => {
      if (!s.familyKey?.startsWith('group.')) return s;
      const { name, group } = slotInfo(s, catalog);
      return { ...s, muscle: group!, label: name, group, kind: 'variation' };
    }),
  }));

/** Everything the review pages need, once it's all loaded. */
export function usePrograms() {
  const { splits, error: e1 } = useSplits();
  const { recipes, error: e2 } = useRecipes();
  const { goals: allGoals, error: e3 } = useGoals();
  const { catalog, error: e4 } = useCatalog();
  const { locks, reviewed, error: e5, reload } = useLockedPrograms();
  const { plans, error: e6 } = useDayPlans();
  const error = e1 ?? e2 ?? e3 ?? e4 ?? e5 ?? e6;
  if (error || !splits || !recipes || !allGoals || !catalog || !locks || !plans) return { error, data: null };

  const goals = allGoals.filter((g) => g.enabled);
  const written = (dayType: string | null, minutes: number) => plans.find((p) => p.day_type === dayType && p.minutes === minutes);
  const isFinished = (dayType: string | null, minutes: number) => !!written(dayType, minutes)?.done;

  const scenarios = (split: ContentSplit): Scenario[] =>
    goals.flatMap((goal) => LENGTHS.map((minutes) => ({ id: lockId(split.key, minutes, goal.goal_key), split, minutes, goal })));

  /** The program as people get it. */
  const programOf = ({ id, split, minutes, goal }: Scenario): LockedDay[] => {
    const fromPlan = (dayType: string | null) => {
      const plan = written(dayType, minutes);
      return plan && toLockedSlots(plan.slots, goal.goal_key, catalog);
    };
    // Changed but not reviewed: the days left alone still follow the shared ones.
    if (locks[id]) {
      const days = repaired(locks[id], catalog);
      return reviewed[id] ? days : days.map((d) => ({ ...d, slots: (d.fromDay && fromPlan(d.dayType)) || d.slots }));
    }
    const made = generateProgram(split, recipes as ContentRecipe[], goal, minutes, catalog).map((d) => {
      const slots = fromPlan(d.dayType) as unknown as GenDay['slots'] | undefined;
      return slots ? { ...d, slots, dropped: 0, note: undefined, fromDay: true } : d;
    });
    return toLocked(made);
  };

  /** Changed at this level in this program, so it doesn't follow anything there. */
  const isOwn = (day: LockedDay, level: Level) => level !== 'balanced' && !!day.levels?.[level] && !day.levels[level]!.follows;

  /** A program day's slots at a level: its own, else the shared day's while it follows that, else worked out from its Muscles ones. */
  const slotsAt = ({ id, minutes, goal }: Scenario, day: LockedDay, level: Level): LockedSlot[] => {
    if (level === 'balanced') return day.slots;
    const kept = day.levels?.[level];
    if (kept && (reviewed[id] || !kept.follows)) return kept.slots;
    const plan = !reviewed[id] && day.fromDay ? written(day.dayType, minutes) : undefined;
    return plan
      ? toLockedSlots(planSlots(plan, level, catalog), goal.goal_key, catalog)
      : toLockedSlots(derive(fromLockedSlots(day.slots), level, day.dayType, catalog), '', catalog);
  };
  const daysAt = (s: Scenario, days: LockedDay[], level: Level) => days.map((d) => ({ ...d, slots: slotsAt(s, d, level) }));

  /** The program with some days' slots replaced at a level (null = follow again).
      Back to what it would be anyway, and the day follows again too. */
  const withSlots = (s: Scenario, days: LockedDay[], week: Record<number, DaySlot[] | null>, level: Level): LockedDay[] => {
    if (level === 'balanced') return withWeek(days, week as Week, catalog);
    return days.map((d) => {
      if (!(d.weekday in week)) return d;
      const { levels, ...rest } = d;
      const { [level]: _, ...others } = levels ?? {};
      const follows: LockedDay = Object.keys(others).length ? { ...rest, levels: others } : rest;
      const given = week[d.weekday];
      if (!given) return follows;
      const slots = toLockedSlots(given, '', catalog);
      return sameSlots({ ...rest, slots }, { ...rest, slots: slotsAt(s, follows, level) }) ? follows : { ...follows, levels: { ...others, [level]: { slots } } };
    });
  };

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

  /** Save several programs. Returns what went wrong, if anything did. */
  const save = async (list: { scenario: Scenario; days: LockedDay[]; reviewed: boolean }[]): Promise<string | null> => {
    const results = await Promise.all(
      list.map(({ scenario: s, days, reviewed: r }) => saveProgram(s.split.key, s.minutes, s.goal.goal_key, toSave(s, days, r), r)),
    );
    const failed = results.filter((r) => r.error);
    if (!failed.length) return null;
    return `${failed.length === list.length ? "Couldn't save" : `Couldn't save ${failed.length} of ${list.length} programs`}: ${failed[0].error!.message}`;
  };

  const statusOf = ({ id, split, minutes }: Scenario): Status => {
    if (reviewed[id]) return 'reviewed';
    if (locks[id]) return 'edited';
    const days = split.day_assignments;
    if (!days.length || !days.every((d) => written(d.day_type, minutes))) return 'none';
    return days.every((d) => isFinished(d.day_type, minutes)) ? 'ready' : 'draft';
  };

  return { error: null, data: { splits, recipes, goals, catalog, scenarios, programOf, statusOf, isFinished, isOwn, daysAt, withSlots, save, hasSaved: (id: string) => !!locks[id], reviewed, reload } };
}
export type Programs = NonNullable<ReturnType<typeof usePrograms>['data']>;

const slotsSaid = (slots: LockedSlot[]) => slots.map((s) => [s.familyKey, s.muscleId, s.sets, s.reps, s.repsPerSet ?? null, s.rest]);
/** Two days hold the same at Muscles. */
export const sameSlots = (a: LockedDay, b: LockedDay) => JSON.stringify(slotsSaid(a.slots)) === JSON.stringify(slotsSaid(b.slots));
/** What a program says, its own levels included, without the display extras or key order. */
export const signature = (days: LockedDay[]) =>
  JSON.stringify(days.map((d) => {
    const own = OTHER_LEVELS.flatMap((l) => (d.levels?.[l] && !d.levels[l]!.follows ? [[l, slotsSaid(d.levels[l]!.slots)]] : []));
    return [d.weekday, !!d.fromDay, slotsSaid(d.slots), ...(own.length ? [own] : [])];
  }));

export type Week = Record<number, DaySlot[]>;

/** The program with some days' slots replaced. A day that really changed is
    this split's own from then on, so it stops following the shared day. */
export function withWeek(days: LockedDay[], week: Week, catalog: Catalog): LockedDay[] {
  return days.map((d) => {
    if (!week[d.weekday]) return d;
    const slots = toLockedSlots(week[d.weekday], '', catalog);
    return sameSlots({ ...d, slots }, d) ? d : { ...d, slots, fromDay: false };
  });
}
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
