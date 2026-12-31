import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { slotMinutes } from './generate';
import type { Catalog, LockedSlot } from './content';
import { GROUP_LABEL } from './coverage';

// Shared days: one kind of day at one length ("Push, 45 minutes"), written
// once and used by every split that has it (content_day_plans, 0202). Program
// preview and the app (slots-app generator/day-plans.ts) build programs from
// them, drafts included. `done` = finished, which locks it here.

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
  /** Its own slots at Muscle Groups and Movements, where they were changed (freedom.ts). */
  levels?: { freedom?: DaySlot[]; structure?: DaySlot[] };
}

/** A strength day's heavy lifts: its first two (Jason, 2026-12-26). The rest is the muscle day. */
const HEAVY_SLOTS = 2;

/** Strength from the muscle numbers. Of the day's first two, a big lift (2:30
    rest or more) goes to 6s, the next size down drops 2 reps, both rest 30s
    longer, and a small one stays the same. Every slot after them stays the same
    too. The app has a copy. `index` is the slot's place in the day. */
export function strengthRule({ reps, rest }: Target, index: number): Target {
  if (index >= HEAVY_SLOTS || rest < 120) return { reps, rest };
  const ramp = reps.some((r) => r !== reps[0]);
  const lower = (r: number) =>
    rest >= 150 ? (ramp ? Math.max(Math.min(r, 4), r - 4) : Math.min(r, 6)) : Math.max(Math.min(r, 6), r - 2);
  return { reps: reps.map(lower), rest: Math.min(Math.max(rest, 180), rest + 30) };
}

export const isStrength = (goalKey: string) => goalKey === 'strength';
export const targetFor = (s: DaySlot, goalKey: string, index: number): Target => (isStrength(goalKey) ? (s.strength ?? strengthRule(s, index)) : s);

/** A list of reps made exactly `n` sets long. */
const fit = (reps: number[], n: number) => Array.from({ length: n }, (_, i) => reps[i] ?? reps[reps.length - 1] ?? 10);

/** Strength rests longer, so it can have fewer sets of its own. The muscle
    number carries over to it only while the two are the same. */
export function withSets(s: DaySlot, n: number, goalKey: string, index: number): DaySlot {
  if (isStrength(goalKey)) return withTarget(s, goalKey, index, { reps: fit(targetFor(s, goalKey, index).reps, n) });
  const follows = s.strength?.reps.length === s.reps.length;
  return { ...s, reps: fit(s.reps, n), strength: s.strength && follows ? { ...s.strength, reps: fit(s.strength.reps, n) } : s.strength };
}

export const withTarget = (s: DaySlot, goalKey: string, index: number, change: Partial<Target>): DaySlot =>
  isStrength(goalKey) ? { ...s, strength: { ...targetFor(s, goalKey, index), ...change } } : { ...s, ...change };

export const dayMinutes = (slots: DaySlot[], goalKey: string) =>
  Math.round(slots.reduce((t, s, i) => {
    const { reps, rest } = targetFor(s, goalKey, i);
    return t + slotMinutes(reps.length, rest);
  }, 0));

/** A few minutes over is fine: the reviewed days run up to 4 over. */
export const isTooLong = (est: number, minutes: number) => est > minutes + 5;

export function slotInfo(s: { familyKey: string | null; muscleId: string | null }, catalog: Catalog) {
  if (s.familyKey?.startsWith('group.')) {
    const g = s.familyKey.slice(6);
    return { name: GROUP_LABEL[g] ?? g, group: g as string | null, kind: 'Any ' + (GROUP_LABEL[g] ?? g).toLowerCase() + ' exercise' };
  }
  if (s.familyKey) {
    const f = catalog.familiesByKey.get(s.familyKey);
    return { name: f?.display_name ?? s.familyKey, group: f?.muscle_group_raw ?? null, kind: 'Movement' };
  }
  const m = catalog.musclesById.get(s.muscleId ?? '');
  return { name: m?.name ?? 'Missing muscle', group: m?.group_raw ?? null, kind: 'Muscle' };
}

/** A shared day's slots in the shape the app reads. */
export function toLockedSlots(slots: DaySlot[], goalKey: string, catalog: Catalog): LockedSlot[] {
  return slots.map((s, i) => {
    const { reps, rest } = targetFor(s, goalKey, i);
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
    const { data, error } = await supabase.from('content_day_plans').select('day_type, minutes, slots, done, levels');
    if (error) setError(error.message);
    else {
      setError(null);
      setPlans((data ?? []).map(({ levels, ...p }) => (levels ? { ...p, levels } : p)) as DayPlan[]);
    }
  }, []);
  useEffect(() => void reload(), [reload]);
  return { plans, error, reload };
}

/** Save days. Programs that follow them read them live, here and in the app;
    a reviewed one is frozen, so nothing needs carrying over. */
export async function saveDayPlans(changed: DayPlan[]): Promise<string | null> {
  const { error } = await supabase.from('content_day_plans').upsert(changed.map((p) => ({ ...p, levels: p.levels ?? null })));
  return error?.message ?? null;
}
