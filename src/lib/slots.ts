import type { Catalog, LockedSlot } from './content';
import { GROUP_LABEL } from './coverage';

// A program's slots as they're edited, and the numbers that go with them.

export const LENGTHS = [30, 45, 60] as const;
export type Length = (typeof LENGTHS)[number];

type Target = { reps: number[]; rest: number };
export interface DaySlot extends Target {
  /** A movement's key, or a whole group ("group.chest"). */
  familyKey: string | null;
  muscleId: string | null;
}

// What a slot takes: sets are ~45s of work, plus rest between them and setup
// before. The app has a copy (slots-app generator/generate.ts), so a program
// reads the same length here and there.
const SET_WORK_SECONDS = 45;
const setupSeconds = (rest: number) => (rest >= 120 ? 120 : 60);
export const slotMinutes = (sets: number, rest: number) => (SET_WORK_SECONDS * sets + rest * Math.max(0, sets - 1) + setupSeconds(rest)) / 60;

/** A strength day's heavy lifts: its first two (Jason, 2026-12-26). The rest is the muscle day. */
const HEAVY_SLOTS = 2;

/** What a slot added to Muscle starts with in Strength. Of the day's first
    two, a big lift (2:30 rest or more) goes to 6s, the next size down drops 2
    reps, both rest 30s longer, and a small one stays the same. Every slot
    after them stays the same too. `index` is its place in the day. */
export function strengthRule({ reps, rest }: Target, index: number): Target {
  if (index >= HEAVY_SLOTS || rest < 120) return { reps, rest };
  const ramp = reps.some((r) => r !== reps[0]);
  const lower = (r: number) =>
    rest >= 150 ? (ramp ? Math.max(Math.min(r, 4), r - 4) : Math.min(r, 6)) : Math.max(Math.min(r, 6), r - 2);
  return { reps: reps.map(lower), rest: Math.min(Math.max(rest, 180), rest + 30) };
}

export const isStrength = (goalKey: string) => goalKey === 'strength';

/** A list of reps made exactly `n` sets long. */
export const fit = (reps: number[], n: number) => Array.from({ length: n }, (_, i) => reps[i] ?? reps[reps.length - 1] ?? 10);

export const dayMinutes = (slots: DaySlot[]) => Math.round(slots.reduce((t, s) => t + slotMinutes(s.reps.length, s.rest), 0));

/** A few minutes over is fine: the reviewed days run up to 4 over. */
export const isTooLong = (est: number, minutes: number) => est > minutes + 5;

export function slotInfo(s: { familyKey: string | null; muscleId: string | null }, catalog: Catalog) {
  if (s.familyKey?.startsWith('group.')) {
    const g = s.familyKey.slice(6);
    return { name: GROUP_LABEL[g] ?? g, group: g as string | null };
  }
  if (s.familyKey) {
    const f = catalog.familiesByKey.get(s.familyKey);
    return { name: f?.display_name ?? s.familyKey, group: f?.muscle_group_raw ?? null };
  }
  const m = catalog.musclesById.get(s.muscleId ?? '');
  return { name: m?.name ?? 'Missing muscle', group: m?.group_raw ?? null };
}

/** Slots in the shape they're saved in and the app reads. */
export function toLockedSlots(slots: DaySlot[], catalog: Catalog): LockedSlot[] {
  return slots.map((s) => {
    const { reps, rest } = s;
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

/** Saved slots as slots to edit. */
export const fromLockedSlots = (slots: LockedSlot[]): DaySlot[] =>
  slots.map((s) => ({
    familyKey: s.familyKey,
    muscleId: s.muscleId,
    reps: fit(s.repsPerSet?.length ? s.repsPerSet : [s.reps], s.sets),
    rest: s.rest,
  }));
