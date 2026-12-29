import type { Catalog } from './content';
import { supabase } from './supabase';

const count = (n: number, one: string, many: string) => (n === 0 ? null : n === 1 ? `1 ${one}` : `${n} ${many}`);

/** The exercises tagged with a muscle or collection (its id) or in a variation (its key), in any way. */
export const exercisesUsing = (catalog: Catalog, id: string) =>
  catalog.exercises.filter((e) =>
    [e.primary_muscle_id, e.collection_id, e.movement_family_key, ...e.secondary_muscle_ids, ...(e.additional_primary_muscle_ids ?? [])].includes(id),
  );

/**
 * Everything still using a muscle (its id) or variation (its key), as
 * "3 exercises", "2 days"… Most of these keep the id inside JSON or a list,
 * where the database can't stop a delete from leaving it pointing at nothing.
 * Throws when it can't tell.
 */
export async function whereUsed(id: string, catalog: Catalog): Promise<string[]> {
  const [days, splits, programs, slots] = await Promise.all([
    supabase.from('content_day_plans').select('day_type, slots, levels'),
    supabase.from('content_split_templates').select('key, day_assignments'),
    supabase.from('content_locked_programs').select('split_key, days'),
    supabase.from('content_day_recipe_slots').select('recipe_id, family_key, muscle_id'),
  ]);
  const error = days.error ?? splits.error ?? programs.error ?? slots.error;
  if (error) throw new Error(error.message);
  const using = <T,>(rows: T[] | null) => (rows ?? []).filter((r) => JSON.stringify(r).includes(`"${id}"`));
  return [
    count(exercisesUsing(catalog, id).length, 'exercise', 'exercises'),
    count(new Set(using(days.data).map((d) => d.day_type)).size, 'day', 'days'),
    count(using(splits.data).length, 'split', 'splits'),
    count(using(programs.data).length, 'saved program', 'saved programs'),
    count(catalog.families.filter((f) => f.includes?.includes(id)).length, 'broader variation', 'broader variations'),
    count(new Set(using(slots.data).map((s) => s.recipe_id)).size, 'old day recipe', 'old day recipes'),
  ].filter((x): x is string => !!x);
}
