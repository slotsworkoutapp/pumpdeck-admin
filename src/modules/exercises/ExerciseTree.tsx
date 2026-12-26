import { useMemo } from 'react';
import { kindLabel, equipmentLabel, type Catalog, type ContentExercise } from '../../lib/content';
import { GROUP_ORDER as MAPPED_GROUPS } from '../../lib/bodymap';
import { BODY_REGIONS, REGION_GROUPS, REGION_LABEL, regionOf, type BodyRegion } from '../../lib/regions';
import { BodyCrop } from '../../components/BodyCrop';

const HAS_MAP = new Set<string>(MAPPED_GROUPS);

// Muscle group → Primary muscle → Variation → Exercises, mirroring the app's
// add-exercise browser so the full default structure is visible.
const GROUP_ORDER = [...BODY_REGIONS, 'chest', 'back', 'shoulders', 'legs', 'core', 'biceps', 'triceps', 'forearms', 'focus', 'cardio', 'other'];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const isRegion = (key: string): key is BodyRegion => key in REGION_LABEL;

interface FamNode { key: string; name: string; sort: number; exercises: ContentExercise[] }
interface MuscleNode { id: string; name: string; sort: number; families: FamNode[]; loose: ContentExercise[] }
interface GroupNode { key: string; label: string; count: number; muscles: MuscleNode[] }

export default function ExerciseTree({
  catalog,
  posters,
  groupFilter,
  kindFilter,
  onOpen,
  onOpenMuscle,
  onOpenVariation,
}: {
  catalog: Catalog;
  posters: Map<string, string>;
  groupFilter?: string | null;
  kindFilter?: string | null;
  onOpen: (id: string) => void;
  onOpenMuscle: (id: string) => void;
  onOpenVariation: (key: string) => void;
}) {
  const groups = useMemo<GroupNode[]>(() => {
    const byName = (a: ContentExercise, b: ContentExercise) => a.name.localeCompare(b.name);

    // `groupFilter` carries four kinds of filter. An anatomical group or a
    // body region ('upper') is matched on the group node below; the other two can't be, so they narrow
    // the exercises up front:
    //   'chest'        — a muscle group
    //   'focus:<id>'   — one training type (Mobility, Plyometrics, ...)
    //   'cardio'       — the cardio TYPE, which is a different axis: most
    //                    cardio has no primary muscle at all, and Yoga is both
    //                    cardio-typed and tagged Mobility.
    const focusID = groupFilter?.startsWith('focus:') ? groupFilter.slice(6) : null;
    const source = catalog.exercises.filter((e) => {
      // The pair is a narrowing, not a kind: only exercises carrying a second
      // kind at all. Checked before the rule below, which would otherwise never
      // match a compound value against a single column.
      if (kindFilter === 'warmup+cooldown') {
        if (!e.also_kind_raw) return false;
      } else if (kindFilter && e.kind_raw !== kindFilter && e.also_kind_raw !== kindFilter) {
        // `isAvailable(as:)` in the app: an exercise offered as two kinds
        // answers to both, so a Warm-up & Stretch shows under either filter.
        return false;
      }
      if (groupFilter === 'cardio') return e.type_raw === 'cardio';
      if (focusID) return e.collection_id === focusID;
      return true;
    });

    // group -> muscleKey -> bucket
    const tree = new Map<string, Map<string, { name: string; sort: number; fams: Map<string, ContentExercise[]>; loose: ContentExercise[] }>>();
    for (const e of source) {
      // A muscle files it anatomically; otherwise its collection is its home,
      // shown as a node under FOCUS. Only what has neither lands in "other".
      const anatomical = e.primary_muscle_id ? catalog.musclesById.get(e.primary_muscle_id) : undefined;
      const collection = !anatomical && e.collection_id ? catalog.musclesById.get(e.collection_id) : undefined;
      const m = anatomical ?? collection;

      // Warm-ups and stretches have no primary muscle — they file by GROUP —
      // so this used to put every one of them under Collections and nowhere
      // else. Clicking Chest could never surface a chest stretch, which is
      // exactly the thing you'd open the group to check.
      //
      // They appear under each group they file under, deliberately: a doorway
      // chest stretch really is chest AND shoulders, and showing it once under
      // whichever came first would answer "are there chest stretches?" wrongly
      // for one of them.
      //
      // One filed as upper, lower or full body gets that one heading instead
      // of a copy under each of its seven or so groups.
      const groupFiled = !anatomical && !!e.primary_groups_raw?.length;
      const region = groupFiled ? regionOf(e.primary_groups_raw) : null;
      const filedGroups = groupFiled
        ? region ? [region] : e.primary_groups_raw!
        // Cardio with neither a muscle nor a collection gets its own group
        // rather than "Other / No primary muscle". Guarded on having no home at
        // all, so Yoga — cardio-typed AND tagged Mobility — stays under Mobility.
        : [m?.group_raw ?? (e.type_raw === 'cardio' ? 'cardio' : 'other')];

      for (const group of filedGroups) {
        // Within a group, a group-filed exercise sits under the HEADS it tags,
        // matching how the app sections these. No rule to duplicate here about
        // which groups keep heads: the data already says it. A chest stretch
        // tags no chest head, so it falls straight under CHEST — a headless
        // node — exactly as the app renders it.
        const nodes = groupFiled
          ? (e.secondary_muscle_ids
              .map((id) => catalog.musclesById.get(id))
              .filter((h) => h?.group_raw === group) as (typeof m)[])
          : [m];
        if (!nodes.length) nodes.push(undefined);

        if (!tree.has(group)) tree.set(group, new Map());
        const groupMap = tree.get(group)!;

        for (const node of nodes) {
          // '_group' is "filed here, but under no head" and draws no header;
          // '_none' is genuinely homeless and says so.
          const muscleKey = node?.id ?? (groupFiled ? '_group' : '_none');
          const muscleName = node?.name ?? (groupFiled ? '' : 'No primary muscle');
          const muscleSort = node?.sort_order ?? 999;

          if (!groupMap.has(muscleKey)) groupMap.set(muscleKey, { name: muscleName, sort: muscleSort, fams: new Map(), loose: [] });
          const bucket = groupMap.get(muscleKey)!;

          if (e.movement_family_key) {
            if (!bucket.fams.has(e.movement_family_key)) bucket.fams.set(e.movement_family_key, []);
            bucket.fams.get(e.movement_family_key)!.push(e);
          } else bucket.loose.push(e);
        }
      }
    }

    return GROUP_ORDER.filter((g) => tree.has(g)).map((g) => {
      const groupMap = tree.get(g)!;
      // DISTINCT exercises, not summed bucket sizes: one stretch that tags two
      // heads of the same group is listed under both, and counting it twice
      // would say Back has more content than it has.
      const seen = new Set<string>();
      const muscles: MuscleNode[] = [...groupMap.entries()]
        .map(([id, b]) => {
          const families: FamNode[] = [...b.fams.entries()]
            .map(([key, list]) => ({
              key,
              name: catalog.familiesByKey.get(key)?.display_name ?? key,
              sort: catalog.familiesByKey.get(key)?.sort_order ?? 999,
              exercises: list.sort(byName),
            }))
            .sort((a, b) => a.sort - b.sort);
          for (const list of b.fams.values()) for (const e of list) seen.add(e.id);
          for (const e of b.loose) seen.add(e.id);
          return { id, name: b.name, sort: b.sort, families, loose: b.loose.sort(byName) };
        })
        .sort((a, b) => a.sort - b.sort);
      const count = seen.size;
      return { key: g, label: isRegion(g) ? REGION_LABEL[g] : g === 'focus' ? 'Collections' : cap(g), count, muscles };
    });
  }, [catalog, groupFilter, kindFilter]);

  const secondaryOf = (e: ContentExercise) =>
    e.secondary_muscle_ids.map((id) => catalog.musclesById.get(id)?.name).filter(Boolean).join(', ');

  // Only worth showing where it isn't already the node you're standing in —
  // i.e. on an exercise that has a muscle AND a collection.
  const collectionOf = (e: ContentExercise) =>
    e.primary_muscle_id && e.collection_id ? catalog.musclesById.get(e.collection_id)?.name : undefined;

  return (
    <div className="space-y-4">
      {groups
        .filter((g) => {
          // The exercise-level filters above already narrowed things, so every
          // remaining group is relevant; only an anatomical filter matches here.
          if (!groupFilter || groupFilter === 'cardio' || groupFilter.startsWith('focus:')) return true;
          // An upper body stretch is a chest stretch too, so Chest shows both.
          return g.key === groupFilter || (isRegion(g.key) && REGION_GROUPS[g.key].includes(groupFilter));
        })
        .map((g) => (
        <div key={g.key} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-100 px-4 py-2">
            {isRegion(g.key) && <BodyCrop muscles={catalog.muscles.filter((m) => REGION_GROUPS[g.key as BodyRegion].includes(m.group_raw))} side="front" size={28} />}
            {HAS_MAP.has(g.key) && <img src={`/maps/${g.key}.svg`} alt="" className="size-7 object-contain" />}
            <span className="font-bold uppercase tracking-wide text-slate-700">{g.label}</span>
            <span className="text-xs font-semibold text-slate-400">{g.count}</span>
          </div>
          <div className="divide-y divide-slate-100">
            {g.muscles.map((m) => (
              <div key={m.id} className="px-3 py-2">
                {/* '_group' is filed under this group with no head named —
                    the group heading above it is already the answer, so it
                    draws nothing rather than a redundant second label. */}
                {m.id === '_group' ? null : m.id === '_none' ? (
                  <div className="mb-1 px-1 text-sm font-bold text-slate-900">{m.name}</div>
                ) : (
                  <button
                    onClick={() => onOpenMuscle(m.id)}
                    className="group mb-1 flex items-center gap-1.5 rounded px-1 text-sm font-bold text-slate-900 hover:text-accent-text"
                  >
                    {m.name}
                    <EditHint />
                  </button>
                )}
                <div className="space-y-2">
                  {m.families.map((f) => (
                    <div key={f.key}>
                      <button
                        onClick={() => onOpenVariation(f.key)}
                        className="group mb-0.5 flex items-center gap-1.5 rounded px-1 hover:bg-selected"
                      >
                        <VariationIcon />
                        <span className="text-xs font-bold uppercase tracking-wide text-accent-text">{f.name}</span>
                        <span className="text-[10px] font-semibold text-slate-400">variation · {f.exercises.length}</span>
                        <EditHint />
                      </button>
                      <div className="ml-3 border-l-2 border-slate-100 pl-2">
                        {f.exercises.map((e) => (
                          <ExRow key={e.id} e={e} secondary={secondaryOf(e)} collection={collectionOf(e)} poster={posters.get(e.id)} onOpen={onOpen} />
                        ))}
                      </div>
                    </div>
                  ))}
                  {/* Exercises in no variation are SIBLINGS of the variations,
                      not members of one — so they sit at the variation-header
                      indent, not the member indent. They used to share the
                      members' `ml-3 pl-2` and differ only by a transparent left
                      rule, which read as "the last variation also contains
                      these": Wall Sit looked like a second Leg Extension. */}
                  {m.loose.length > 0 && (
                    <div>
                      {m.families.length > 0 && (
                        <div className="mb-0.5 px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          No variation
                        </div>
                      )}
                      {m.loose.map((e) => (
                        <ExRow key={e.id} e={e} secondary={secondaryOf(e)} collection={collectionOf(e)} poster={posters.get(e.id)} onOpen={onOpen} />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// A small thumbnail square: the exercise's poster if it has one, else an empty
// placeholder — so you can see at a glance which exercises still need media.
export function Thumb({ url }: { url?: string }) {
  return url ? (
    <img src={url} alt="" className="size-8 shrink-0 rounded-md border border-slate-200 object-cover" />
  ) : (
    <div className="grid size-8 shrink-0 place-items-center rounded-md border border-dashed border-slate-200 bg-slate-50">
      <svg viewBox="0 0 24 24" className="size-3.5 text-slate-300" fill="none" stroke="currentColor" strokeWidth={2}>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="m3 16 5-5 4 4 3-3 6 6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

function ExRow({ e, secondary, collection, poster, onOpen }: { e: ContentExercise; secondary: string; collection?: string; poster?: string; onOpen: (id: string) => void }) {
  return (
    <button
      onClick={() => onOpen(e.id)}
      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50"
    >
      <Thumb url={poster} />
      <span className="font-semibold text-slate-800">{e.name}</span>
      {e.kind_raw !== 'normal' && <span className="text-[10px] font-semibold uppercase text-slate-400">{kindLabel(e.kind_raw)}</span>}
      {!e.enabled && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-500">off</span>}
      {secondary && <span className="truncate text-xs text-slate-400">· {secondary}</span>}
      {collection && (
        <span className="shrink-0 rounded bg-accent-tint px-1.5 py-0.5 text-[10px] font-semibold text-accent-text">{collection}</span>
      )}
      {!e.trains_tagged_muscle && (e.primary_muscle_id || e.secondary_muscle_ids.length > 0) && (
        <span className="shrink-0 text-[10px] font-semibold uppercase text-slate-300" title="Tagged muscles don't earn volume credit">no credit</span>
      )}
      {/* Equipment sits with the rest time on the right — it's a property of
          the exercise, not part of its name, and right-aligning keeps the
          column scannable when you're auditing what's been tagged. Untagged
          rows show nothing rather than a dash, so gaps stand out. */}
      <span className="ml-auto flex shrink-0 items-center gap-2">
        {e.equipment && (
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
            {equipmentLabel(e.equipment)}
          </span>
        )}
        <span className="tabular-nums text-xs text-slate-400">{e.default_rest_seconds}s</span>
      </span>
    </button>
  );
}

// A faint pencil that appears on hover, hinting the node is editable.
function EditHint() {
  return (
    <svg viewBox="0 0 24 24" className="size-3 shrink-0 text-slate-300 opacity-0 transition group-hover:opacity-100" fill="none" stroke="currentColor" strokeWidth={2}>
      <path d="M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function VariationIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5 text-accent-text" fill="currentColor">
      <path d="M12 3 3 8l9 5 9-5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5" />
    </svg>
  );
}
