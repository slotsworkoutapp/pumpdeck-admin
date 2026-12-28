import { GROUP_ORDER } from './bodymap';
import type { Catalog, ContentExercise, ContentMuscle } from './content';

// Where an exercise in a collection is listed: the same rule as the app's
// (slots-app/src/features/catalog/catalog.ts). Only where it's listed: what
// its sets count toward is trains_tagged_muscle.

type Filing = Pick<ContentExercise, 'kind_raw' | 'also_kind_raw' | 'movement_family_key' | 'shows_under_muscles'>;

/**
 * "Shows under its muscles" as its switch reads: the answer given, else the
 * starting value. That's on for a warm-up or stretch and for one in a muscle's
 * own variation (Bench Press is chest.flat_press), off for other workout
 * exercises (Barbell Jump Squat is Power's).
 */
export function showsUnderMuscles(e: Filing): boolean {
  if (e.shows_under_muscles != null) return e.shows_under_muscles;
  if ([e.kind_raw, e.also_kind_raw].some((k) => k === 'warmup' || k === 'cooldown')) return true;
  return (GROUP_ORDER as readonly string[]).includes(e.movement_family_key?.split('.')[0] ?? '');
}

/** The collection an exercise is listed under ONLY, or null. */
export function ownCollection(e: Filing & Pick<ContentExercise, 'collection_id'>, catalog: Catalog): ContentMuscle | null {
  const collection = e.collection_id ? catalog.musclesById.get(e.collection_id) : undefined;
  return collection && !showsUnderMuscles(e) ? collection : null;
}
