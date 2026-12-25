import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { slotMinutes } from './generate';
import type { Catalog, LockedDay, LockedProgram, LockedSlot } from './content';
import { GROUP_LABEL } from './coverage';

// Finished days: one kind of day at one length ("Push, 45 minutes"), written
// once and used by every split that has it (content_day_plans, 0202). Program
// preview builds programs from the ones marked done.

export const LENGTHS = [30, 45, 60] as const;
export type Length = (typeof LENGTHS)[number];

type Target = { reps: number[]; rest: number };
export interface DaySlot extends Target {
  /** A variation's key, or a whole group ("group.chest"). */
  familyKey: string | null;
  muscleId: string | null;
  /** Strength's own numbers. Null = the rule below. */
  strength: Target | null;
}
export interface DayPlan {
  day_type: string;
  minutes: Length;
  slots: DaySlot[];
  done: boolean;
}

/** Strength from the muscle numbers, the way the reviewed Full Body days do it:
    the big lifts (2:30 rest or more) go to 6s, the next ones drop 2 reps, both
    rest 30s longer, and small lifts stay the same. */
export function strengthRule({ reps, rest }: Target): Target {
  if (rest < 120) return { reps, rest };
  const ramp = reps.some((r) => r !== reps[0]);
  const lower = (r: number) =>
    rest >= 150 ? (ramp ? Math.max(Math.min(r, 4), r - 4) : Math.min(r, 6)) : Math.max(Math.min(r, 6), r - 2);
  return { reps: reps.map(lower), rest: Math.min(Math.max(rest, 180), rest + 30) };
}

export const isStrength = (goalKey: string) => goalKey === 'strength';
export const targetFor = (s: DaySlot, goalKey: string): Target => (isStrength(goalKey) ? (s.strength ?? strengthRule(s)) : s);

/** A list of reps made exactly `n` sets long. */
const fit = (reps: number[], n: number) => Array.from({ length: n }, (_, i) => reps[i] ?? reps[reps.length - 1] ?? 10);

/** Sets belong to the day, so both goals keep the same number of them. */
export const withSets = (s: DaySlot, n: number): DaySlot => ({
  ...s,
  reps: fit(s.reps, n),
  strength: s.strength && { ...s.strength, reps: fit(s.strength.reps, n) },
});

export const withTarget = (s: DaySlot, goalKey: string, change: Partial<Target>): DaySlot =>
  isStrength(goalKey) ? { ...s, strength: { ...targetFor(s, goalKey), ...change } } : { ...s, ...change };

export const dayMinutes = (slots: DaySlot[], goalKey: string) =>
  Math.round(slots.reduce((t, s) => t + slotMinutes(s.reps.length, targetFor(s, goalKey).rest), 0));

/** A few minutes over is fine: the reviewed days run up to 4 over. */
export const isTooLong = (est: number, minutes: number) => est > minutes + 5;

export function slotInfo(s: { familyKey: string | null; muscleId: string | null }, catalog: Catalog) {
  if (s.familyKey?.startsWith('group.')) {
    const g = s.familyKey.slice(6);
    return { name: GROUP_LABEL[g] ?? g, group: g as string | null, kind: 'Any ' + (GROUP_LABEL[g] ?? g).toLowerCase() + ' exercise' };
  }
  if (s.familyKey) {
    const f = catalog.familiesByKey.get(s.familyKey);
    return { name: f?.display_name ?? s.familyKey, group: f?.muscle_group_raw ?? null, kind: 'Variation' };
  }
  const m = catalog.musclesById.get(s.muscleId ?? '');
  return { name: m?.name ?? 'Missing muscle', group: m?.group_raw ?? null, kind: 'Muscle' };
}

/** A finished day's slots in the shape the app reads. */
export function toLockedSlots(slots: DaySlot[], goalKey: string, catalog: Catalog): LockedSlot[] {
  return slots.map((s) => {
    const { reps, rest } = targetFor(s, goalKey);
    const { name, group } = slotInfo(s, catalog);
    const familyMuscle = s.familyKey && catalog.exercises.find((e) => e.movement_family_key === s.familyKey && e.primary_muscle_id)?.primary_muscle_id;
    return {
      familyKey: s.familyKey,
      muscleId: s.muscleId,
      sets: reps.length,
      reps: reps[0],
      repsPerSet: reps.some((r) => r !== reps[0]) ? reps : null,
      rest,
      muscle: s.muscleId ?? (s.familyKey?.startsWith('group.') ? group! : familyMuscle || s.familyKey!),
      label: name,
      group,
      kind: s.muscleId ? 'muscle' : 'variation',
      slotId: null,
    };
  });
}

/** A program day's slots as a day to start from. */
export const fromLockedSlots = (slots: LockedSlot[]): DaySlot[] =>
  slots.map((s) => ({
    familyKey: s.familyKey,
    muscleId: s.muscleId,
    reps: fit(s.repsPerSet?.length ? s.repsPerSet : [s.reps], s.sets),
    rest: s.rest,
    strength: null,
  }));

export function useDayPlans() {
  const [plans, setPlans] = useState<DayPlan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const { data, error } = await supabase.from('content_day_plans').select('day_type, minutes, slots, done');
    if (error) setError(error.message);
    else {
      setError(null);
      setPlans((data ?? []) as DayPlan[]);
    }
  }, []);
  useEffect(() => void reload(), [reload]);
  return { plans, error, reload };
}

/** Programs that use this kind of day at this length, as is (`fromDay`). */
export const programsUsing = (programs: LockedProgram[], dayType: string, minutes: number) =>
  programs.filter((p) => p.minutes === minutes && p.days.some((d) => d.fromDay && d.dayType === dayType));

/** Save one kind of day, and carry it into the programs already using it. */
export async function saveDayPlans(changed: DayPlan[], catalog: Catalog): Promise<string | null> {
  const { error } = await supabase.from('content_day_plans').upsert(changed);
  if (error) return error.message;
  // Read fresh: a program may have been edited in another tab since.
  const { data, error: readError } = await supabase.from('content_locked_programs').select('*');
  if (readError) return `The day is saved, but its programs weren't updated: ${readError.message}`;
  for (const plan of changed) {
    for (const p of programsUsing((data ?? []) as LockedProgram[], plan.day_type, plan.minutes)) {
      const days: LockedDay[] = p.days.map((d) =>
        d.fromDay && d.dayType === plan.day_type ? { ...d, slots: toLockedSlots(plan.slots, p.goal_key, catalog) } : d,
      );
      const { error } = await supabase
        .from('content_locked_programs')
        .update({ days })
        .match({ split_key: p.split_key, minutes: p.minutes, goal_key: p.goal_key });
      if (error) return `The day is saved, but its programs weren't all updated: ${error.message}. Save again to retry.`;
    }
  }
  return null;
}
