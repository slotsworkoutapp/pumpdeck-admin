import { isSlotOnly, kindsOf, type Catalog, type ContentExercise, type ContentMuscle } from '../../../lib/content';
import { REGION_GROUPS, regionOf, type BodyRegion } from '../../../lib/regions';

// The exercise editor's working copy and its rules, apart from how it looks.

/// A new one starts with no answer ('' or null) for how it's logged, what it's
/// used as and its rest, so nobody saves a default they didn't notice.
export type Form = Omit<ContentExercise, 'id' | 'default_rest_seconds'> & { default_rest_seconds: number | null };
export type SetForm = (change: (f: Form) => Form) => void;

export const blank: Form = {
  name: '',
  type_raw: '',
  kind_raw: '',
  also_kind_raw: null,
  third_kind_raw: null,
  primary_muscle_id: null,
  primary_group_raw: null,
  primary_groups_raw: [],
  collection_id: null,
  trains_tagged_muscle: true,
  shows_under_muscles: null,
  secondary_muscle_ids: [],
  additional_primary_muscle_ids: [],
  default_rest_seconds: null,
  movement_family_key: null,
  equipment: null,
  description: null,
  notes: null,
  // Not on the page: lists are alphabetical. It only decides which exercise a
  // program takes a variation's muscle from (lowest wins), so new ones go last.
  sort_order: 999,
  enabled: true,
};

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const toggled = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

/// The app's words for the stored values.
export const TYPES = [
  { value: 'reps', label: 'Reps & weight', detail: 'Sets of reps, with or without weight', icon: 'dumbbell' },
  { value: 'timed', label: 'Time', detail: 'A hold or a timed set', icon: 'timer' },
  { value: 'cardio', label: 'Distance & time', detail: 'Intervals: how far and how long', icon: 'route' },
] as const;

/// Any mix of these: jumping jacks are conditioning and a warm-up.
export const KINDS = [
  { value: 'normal', label: 'Workout', detail: 'With your working sets', icon: 'dumbbell' },
  { value: 'warmup', label: 'Warm-up', detail: 'Before your working sets', icon: 'flame' },
  { value: 'cooldown', label: 'Stretch', detail: 'After your working sets', icon: 'stretch' },
] as const;

/// "Workout & warm-up", as the app's row says it.
export function kindLabel(f: Form): string | undefined {
  const names = KINDS.filter((k) => kindsOf(f).includes(k.value)).map((k) => k.label);
  return names.length === 3 ? 'All three' : names.map((n, i) => (i ? n.toLowerCase() : n)).join(' & ') || undefined;
}

/// Ticks or unticks one. The last one stays, since an exercise is always
/// something, and they're kept in order: workout, warm-up, stretch.
export function toggleKind(f: Form, kind: string): Form {
  const on = toggled(kindsOf(f), kind);
  const [main, also, third] = KINDS.map((k) => k.value as string).filter((k) => on.includes(k));
  return main ? { ...f, kind_raw: main, also_kind_raw: also ?? null, third_kind_raw: third ?? null } : f;
}

/// A workout that's a warm-up or stretch too: its muscle files the workout, and
/// body areas file the warm-up, so it keeps both.
export const isMixed = (f: Form) => f.kind_raw === 'normal' && !!f.also_kind_raw;

/// ONLY a warm-up or stretch. Those and stretches file by GROUP and list the muscles they reach — the
/// app collapsed its two muscle rows into one for exactly these.
export const isStretchy = (f: Form) => f.kind_raw === 'warmup' || f.kind_raw === 'cooldown';

export const primariesOf = (f: Form) =>
  [f.primary_muscle_id, ...f.additional_primary_muscle_ids.filter((id) => id !== f.primary_muscle_id)].filter((id): id is string => !!id);

export const membersOf = (c: Catalog, key: string, exerciseId: string | null) =>
  c.exercises
    .filter((e) => e.movement_family_key === key && e.id !== exerciseId && e.enabled !== false)
    .sort((a, b) => a.name.localeCompare(b.name));

/// The app's rules: the first muscle picked is the main one, the rest are
/// extra "home" muscles for dual-movers; a muscle can't be both primary and
/// secondary; a main muscle replaces whole groups; and a variation the new
/// main muscle doesn't train comes off (kept, it would file the exercise under
/// a variation of a muscle it no longer trains).
export function togglePrimary(f: Form, id: string, c: Catalog, exerciseId: string | null): Form {
  const next = toggled(primariesOf(f), id);
  const main = next[0] ?? null;
  const members = f.movement_family_key ? membersOf(c, f.movement_family_key, exerciseId) : [];
  const drop = !!main && main !== f.primary_muscle_id && members.length > 0 && !members.some((e) => e.primary_muscle_id === main);
  return {
    ...f,
    primary_muscle_id: main,
    additional_primary_muscle_ids: next.slice(1),
    secondary_muscle_ids: f.secondary_muscle_ids.filter((x) => x !== id),
    primary_groups_raw: next.length && !isMixed(f) ? [] : f.primary_groups_raw,
    movement_family_key: drop ? null : f.movement_family_key,
  };
}

/// Upper, lower or full body as its whole groups; picked again, none. Exact
/// muscles outside it come off: the app files a new user's copy under every
/// tagged muscle's group too, so one left over would undo the region.
export function toggleRegion(f: Form, region: BodyRegion, c: Catalog): Form {
  const on = regionOf(f.primary_groups_raw) === region;
  const groups = REGION_GROUPS[region];
  if (isMixed(f)) return { ...f, primary_groups_raw: on ? [] : [...groups] };
  return {
    ...f,
    primary_muscle_id: null,
    primary_groups_raw: on ? [] : [...groups],
    secondary_muscle_ids: on ? f.secondary_muscle_ids : f.secondary_muscle_ids.filter((id) => groups.includes(c.musclesById.get(id)?.group_raw ?? '')),
  };
}

/// A body part. On a warm-up or stretch it replaces a main muscle.
export const toggleGroup = (f: Form, g: string): Form => ({
  ...f,
  primary_muscle_id: isMixed(f) ? f.primary_muscle_id : null,
  primary_groups_raw: toggled(f.primary_groups_raw, g),
});

/// An exact muscle on a warm-up or stretch. One outside the chosen region adds
/// its body part, for the same reason: the page shows what the app will.
export function toggleTagged(f: Form, id: string, c: Catalog): Form {
  const group = c.musclesById.get(id)?.group_raw;
  const adding = !f.secondary_muscle_ids.includes(id);
  const widen = adding && !!group && !!regionOf(f.primary_groups_raw) && !f.primary_groups_raw.includes(group);
  return {
    ...f,
    secondary_muscle_ids: toggled(f.secondary_muscle_ids, id),
    primary_groups_raw: widen ? [...f.primary_groups_raw, group] : f.primary_groups_raw,
  };
}

/// Variations for the muscle you picked — Upper Chest offers Incline Press and
/// Incline Fly, not all eight chest families and certainly not all 55. A family
/// is offered when some exercise with THIS main muscle is already in it, which
/// is what the app's picker computes.
///
/// Slot-only ones (Chest, Chest Press) are never offered: an exercise keeps its
/// own variation.
///
/// Three deliberate escapes:
///   - no primary muscle: nothing to narrow BY, so show everything
///   - a muscle with no families yet: fall back to its group, or the first
///     variation for a muscle would be unassignable
///   - the family already stored always stays listed, even out of scope, so the
///     page never hides the current answer
export function familiesFor(c: Catalog, f: Form) {
  const muscle = f.primary_muscle_id;
  const families = c.families.filter((x) => !isSlotOnly(x) || x.key === f.movement_family_key);
  if (!muscle) return families;
  const reachable = new Set(c.exercises.filter((e) => e.primary_muscle_id === muscle).map((e) => e.movement_family_key));
  const scoped = families.filter((x) => reachable.has(x.key));
  const group = c.musclesById.get(muscle)?.group_raw;
  const offered = scoped.length ? scoped : families.filter((x) => x.muscle_group_raw === group);
  return families.filter((x) => offered.includes(x) || x.key === f.movement_family_key);
}

/// Collections (Mobility, Plyometrics…) live in `content_muscles` with
/// group_raw='focus' because they share the tagging machinery, but they are
/// NOT muscles: offering them as one is what produced "primary muscle:
/// Plyometrics" rows in the first place.
export const collectionsOf = (c: Catalog): ContentMuscle[] =>
  c.muscles.filter((m) => m.group_raw === 'focus').sort((a, b) => a.sort_order - b.sort_order);

export const isFiled = (f: Form) =>
  f.type_raw === 'cardio' ||
  !!f.collection_id ||
  (isStretchy(f) ? f.primary_groups_raw.length > 0 || f.secondary_muscle_ids.length > 0 : !!f.primary_muscle_id);

/// Cardio, warm-ups and stretches have no rest between sets.
export const hasRest = (f: Form) => f.type_raw !== 'cardio' && !isStretchy(f);

/// What a new exercise needs before it can be saved.
export const isAnswered = (f: Form) =>
  !!f.type_raw && !!f.kind_raw && !!f.equipment && (!hasRest(f) || f.default_rest_seconds !== null) && isFiled(f);

/// The columns to save.
export function toRow(f: Form, isNew: boolean) {
  const stretchy = isStretchy(f);
  const byArea = stretchy || isMixed(f);
  return {
    ...f,
    name: f.name.trim(),
    also_kind_raw: f.also_kind_raw || null,
    third_kind_raw: f.third_kind_raw || null,
    // An older one keeps the rest it has, whatever its kind.
    default_rest_seconds: isNew && !hasRest(f) ? 0 : (f.default_rest_seconds ?? 0),
    // A stretch has no primary and no additional primaries, whatever a row
    // saved before this rule may still be carrying.
    primary_muscle_id: stretchy ? null : f.primary_muscle_id || null,
    movement_family_key: stretchy ? null : f.movement_family_key || null,
    additional_primary_muscle_ids: stretchy ? [] : f.additional_primary_muscle_ids,
    // Where a warm-up or stretch files. The array is what the app reads. The old single column is kept in sync
    // with its first element so a client built before the array still files the
    // exercise somewhere sensible rather than nowhere.
    primary_groups_raw: byArea ? f.primary_groups_raw : [],
    primary_group_raw: byArea && (stretchy || !f.primary_muscle_id) ? (f.primary_groups_raw[0] ?? null) : null,
    collection_id: f.collection_id || null,
    equipment: f.equipment || null,
    description: f.description || null,
    notes: f.notes || null,
  };
}
