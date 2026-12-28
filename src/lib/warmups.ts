import type { Catalog, LockedDay, LockedSlot } from './content';
import type { DaySlot } from './dayPlans';
import { slotMinutes } from './generate';
import type { BodyRegion } from './regions';

// The warm-ups, stretches and plyometrics the app adds when someone asks for them
// (slots-app generator/build.ts, withExtras; keep the two the same). A warm-up
// or stretch adds about 5 minutes, plyometrics about 6. No exercise is cut for them,
// but each takes one set off.
// They're only shown here: a program is saved without them.

export const EXTRA_MINUTES = 5;
const WARMUPS = 2;
const STRETCHES = 4;
const UPPER = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms'];

/** Several warm-ups, or several stretches, as the one row the app shows (slots-app circuit.ts). */
export interface ExtraCircuit { name: string; regions: BodyRegion[]; detail: string }

/** One set off for each extra (warm-up, stretch, plyometrics) while the day runs past
    the time picked: from the last slot with 3 or more sets, never the day's
    first (its main lift). A ramp loses its lightest set. */
export function makeRoom(slots: LockedSlot[], extras: number, minutes: number): LockedSlot[] {
  const out = [...slots];
  for (let n = 0; n < extras; n++) {
    const total = out.reduce((sum, s) => sum + slotMinutes(s.sets, s.rest), 0) + extras * EXTRA_MINUTES;
    if (total <= minutes) break;
    let at = out.length - 1;
    while (at > 0 && out[at].sets < 3) at--;
    if (at <= 0) break;
    const s = out[at];
    const ramp = s.repsPerSet?.slice(1) ?? null;
    out[at] = { ...s, sets: s.sets - 1, reps: ramp?.[0] ?? s.reps, repsPerSet: ramp };
  }
  return out;
}

/** Upper body ones on an upper day, lower on a leg day, some of each on a day with both. */
function regionsFor(day: LockedDay, count: number): BodyRegion[] {
  const groups = new Set(day.slots.map((s) => s.group));
  const upper = UPPER.some((g) => groups.has(g));
  const lower = groups.has('legs');
  const one: BodyRegion = upper ? 'upper' : lower ? 'lower' : 'full';
  return Array.from({ length: count }, (_, i) => (upper && lower && i >= count / 2 ? 'lower' : one));
}

/** The warm-ups as one circuit, no rest between them: 2 rounds. */
export const warmupsFor = (day: LockedDay): ExtraCircuit => ({ name: 'Warm-up circuit', regions: regionsFor(day, WARMUPS), detail: `${WARMUPS} exercises · 2 rounds` });

/** The stretches as one circuit, once through, a minute each. */
export const stretchesFor = (day: LockedDay): ExtraCircuit => ({ name: 'Stretch circuit', regions: regionsFor(day, STRETCHES), detail: `${STRETCHES} exercises · 1 min each` });

/** Training for athleticism: every day with a legs slot opens, after any
    warm-ups, with a slot for the Plyometrics collection, and the person picks
    which one. 3 × 5 whatever the goal, so each rep is fresh and fast. */
export function plyoSlot(catalog: Catalog): DaySlot | null {
  const collection = catalog.muscles.find((m) => m.group_raw === 'focus' && m.enabled !== false && m.name.trim().toLowerCase() === 'plyometrics');
  return collection ? { familyKey: null, muscleId: collection.id, reps: [5, 5, 5], rest: 90, strength: null } : null;
}

export const trainsLegs = (day: LockedDay) => day.slots.some((s) => s.group === 'legs');
