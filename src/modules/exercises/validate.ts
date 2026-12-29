import { isSlotOnly, type Catalog } from '../../lib/content';

export interface Issue {
  severity: 'error' | 'warning';
  message: string;
  entity: string; // what it's about (exercise/family/muscle name)
}

// The validation report — "make sure everything's correct." Read-only checks
// over the whole catalog.
export function validateCatalog(c: Catalog): Issue[] {
  const issues: Issue[] = [];
  const familyMemberCount = new Map<string, number>();
  const targetedMuscleIds = new Set<string>();

  // Only what SHIPS. `enabled` is how content is retired — the snapshot
  // exporter and the app's catalog seeder both filter on it — so a disabled
  // row is already gone as far as users are concerned. Validating it reported
  // nine dead variations as "has no exercises" after their members were
  // deliberately moved out, which is the report describing a decision back to
  // the person who made it.
  const exercises = c.exercises.filter((e) => e.enabled !== false);
  const families = c.families.filter((f) => f.enabled !== false);
  const enabledFamilyKeys = new Set(families.map((f) => f.key));

  for (const e of exercises) {
    // Every non-cardio exercise needs a home: a primary muscle OR a collection.
    // Burpees and mobility work have no honest primary muscle — the collection
    // is what files them, and demanding a muscle is what mis-filed them before.
    if (e.type_raw !== 'cardio' && !e.primary_muscle_id && !e.collection_id) {
      issues.push({ severity: 'error', entity: e.name, message: 'No primary muscle and no collection — nowhere to file it.' });
    }
    if (e.type_raw === 'cardio' && e.primary_muscle_id) {
      issues.push({ severity: 'warning', entity: e.name, message: 'Cardio exercise has a primary muscle (usually muscle-agnostic).' });
    }
    // Primary muscle must resolve, and must be a real muscle — a collection
    // belongs in `collection_id`, not here.
    if (e.primary_muscle_id && !c.musclesById.has(e.primary_muscle_id)) {
      issues.push({ severity: 'error', entity: e.name, message: 'Primary muscle id does not exist in the catalog.' });
    } else if (e.primary_muscle_id && c.musclesById.get(e.primary_muscle_id)?.group_raw === 'focus') {
      issues.push({
        severity: 'error',
        entity: e.name,
        message: `"${c.musclesById.get(e.primary_muscle_id)!.name}" is a collection, not a muscle — move it to the Collection field.`,
      });
    }
    // Collection must resolve, and must actually be a collection.
    if (e.collection_id) {
      const col = c.musclesById.get(e.collection_id);
      if (!col) {
        issues.push({ severity: 'error', entity: e.name, message: 'Collection id does not exist in the catalog.' });
      } else if (col.group_raw !== 'focus') {
        issues.push({ severity: 'error', entity: e.name, message: `"${col.name}" is a muscle, not a collection.` });
      }
    }
    // Secondary muscles must resolve.
    for (const id of e.secondary_muscle_ids) {
      if (!c.musclesById.has(id)) {
        issues.push({ severity: 'error', entity: e.name, message: `Secondary muscle id ${id.slice(0, 8)}… not in catalog.` });
      } else {
        targetedMuscleIds.add(id);
      }
    }
    if (e.primary_muscle_id) targetedMuscleIds.add(e.primary_muscle_id);
    // Family, if set, must resolve.
    if (e.movement_family_key) {
      // Checked against the ENABLED families: a live exercise pointing at a
      // retired one ships a variation the app can't resolve, which is the same
      // failure as pointing at one that never existed.
      if (!enabledFamilyKeys.has(e.movement_family_key)) {
        issues.push({ severity: 'error', entity: e.name, message: `References unknown or retired movement "${e.movement_family_key}".` });
      }
      familyMemberCount.set(e.movement_family_key, (familyMemberCount.get(e.movement_family_key) ?? 0) + 1);
    }
    // Sanity on rest — but plenty of things are MEANT to have none. Cardio and
    // warm-up/cool-down work never rested; neither does anything in a
    // collection, which is where mobility lives now that it's filed by
    // collection rather than by kind. Without that last clause Yoga was
    // reported for a 0 that's simply correct.
    const zeroRestOk =
      e.type_raw === 'cardio' ||
      e.kind_raw === 'warmup' ||
      e.kind_raw === 'cooldown' ||
      !!e.collection_id;
    if (e.default_rest_seconds < 0 || (e.default_rest_seconds === 0 && !zeroRestOk)) {
      issues.push({ severity: 'warning', entity: e.name, message: 'Rest is 0 or negative.' });
    }
    // Untagged equipment is legal (the app shows it to everyone rather than
    // hiding it), but it can't be filtered — so it's the tagging pass's to-do
    // list. A warning, not an error.
    if (!e.equipment) {
      issues.push({ severity: 'warning', entity: e.name, message: 'No equipment tagged — shows for every user, can\'t be filtered.' });
    }
  }

  // An EMPTY family is broken — it renders a variation header with nothing
  // under it, and a slot pointing at it resolves to nothing at log time.
  //
  // A one-member family is not. It used to be flagged as "not a real
  // variation", but a shipped catalog is a starting point: Decline Fly and
  // Kickback are real movements a user fills out with their own exercises, and
  // the family is what gives them somewhere to put them. Flagging those made
  // the report noisy enough to stop reading, which costs more than it caught.
  for (const f of families) {
    // Slot-only ones (Chest Press) are filled by the variations they take, and
    // the virtual "group.<x>" families are group slots, not real movement
    // families — they resolve to every exercise in the group at log time, so
    // "no exercises" here is expected, not a problem.
    if (isSlotOnly(f)) continue;
    if ((familyMemberCount.get(f.key) ?? 0) === 0) {
      issues.push({ severity: 'warning', entity: f.display_name, message: `Movement "${f.key}" has no exercises.` });
    }
  }

  // Anatomical muscles that no exercise targets.
  for (const m of c.muscles) {
    if (m.enabled === false) continue;
    if (m.group_raw !== 'focus' && !targetedMuscleIds.has(m.id)) {
      issues.push({ severity: 'warning', entity: m.name, message: 'No exercise targets this muscle.' });
    }
  }

  return issues;
}
