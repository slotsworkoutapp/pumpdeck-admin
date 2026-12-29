import { useMemo } from 'react';
import { Icon } from '../../components/appUi';
import { kindsOf, equipmentLabel, type Catalog, type ContentExercise } from '../../lib/content';
import { ownCollection } from '../../lib/filing';
import { BODY_REGIONS, REGION_GROUPS, REGION_LABEL, regionOf, type BodyRegion } from '../../lib/regions';
import { BodyCrop } from '../../components/BodyCrop';
import { CollectionPicture, FilingPicture, SlotPlaceholder } from './pictures';
import { formatRest } from './editor/RestPicker';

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

    // A muscle group ('chest') or body region ('upper') is matched on the
    // group node below. A collection ('focus:<id>') can't be, so it narrows
    // the exercises up front.
    const focusID = groupFilter?.startsWith('focus:') ? groupFilter.slice(6) : null;
    const source = catalog.exercises.filter((e) => {
      // A narrowing, not a kind: only exercises used as more than one.
      if (kindFilter === 'several') {
        if (!e.also_kind_raw) return false;
      } else if (kindFilter && !kindsOf(e).includes(kindFilter)) {
        // `isAvailable(as:)` in the app: an exercise offered as two kinds
        // answers to both, so it shows under either filter.
        return false;
      }
      if (focusID) return e.collection_id === focusID;
      return true;
    });

    // group -> muscleKey -> bucket
    const tree = new Map<string, Map<string, { name: string; sort: number; fams: Map<string, ContentExercise[]>; loose: ContentExercise[] }>>();
    for (const e of source) {
      // A collection's own exercise (Barbell Jump Squat is Power's) is only
      // under its collection, shown as a node under FOCUS, as in the app.
      // Otherwise a muscle files it anatomically, or failing that its
      // collection. Only what has neither lands in "other".
      const own = ownCollection(e, catalog);
      // Its body areas are where a warm-up or stretch files, so a workout that's
      // also a warm-up is under its muscle here and under its areas there.
      const byArea = kindFilter !== 'normal' && !!e.primary_groups_raw?.length;
      const anatomical = !own && !byArea && e.primary_muscle_id ? catalog.musclesById.get(e.primary_muscle_id) : undefined;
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
      const groupFiled = !own && byArea;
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

  return (
    <div className="flex flex-col gap-10">
      {groups
        .filter((g) => {
          // A collection already narrowed things above; only a place on the body matches here.
          if (!groupFilter || groupFilter.startsWith('focus:')) return true;
          // An upper body stretch is a chest stretch too, so Chest shows both.
          return g.key === groupFilter || (isRegion(g.key) && REGION_GROUPS[g.key].includes(groupFilter));
        })
        .map((g) => (
          <section key={g.key} aria-label={g.label} className="@container flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <FilingPicture filing={g.key} catalog={catalog} size={44} />
              <h2 className="text-[22px] font-bold leading-7">{g.label}</h2>
              <span className="text-[15px] tabular-nums text-slate-500">{g.count}</span>
            </div>
            <div className={g.muscles.length > 1 ? 'gap-3 @3xl:columns-2' : ''}>
              {g.muscles.map((m) => (
                <div key={m.id} className="mb-3 break-inside-avoid overflow-hidden rounded-[20px] border border-slate-200 bg-white py-1.5">
                  {/* '_group' is filed under this group with no muscle named,
                      so the group's own heading already says it. */}
                  {m.id === '_none' ? (
                    <h3 className="px-4 py-2 text-[17px] font-semibold">{m.name}</h3>
                  ) : m.id !== '_group' && (
                    <button type="button" onClick={() => onOpenMuscle(m.id)} aria-label={`Edit ${m.name}`} className="group flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-slate-50">
                      {g.key === 'focus' ? <CollectionPicture collection={catalog.musclesById.get(m.id)!} size={36} /> : <BodyCrop muscles={[catalog.musclesById.get(m.id)!]} size={36} />}
                      <span className="text-[17px] font-semibold">{m.name}</span>
                      {catalog.musclesById.get(m.id)?.enabled === false && <Off />}
                      <EditHint />
                    </button>
                  )}
                  {m.families.map((f) => (
                    <div key={f.key}>
                      <button type="button" onClick={() => onOpenVariation(f.key)} aria-label={`Edit the ${f.name} movement`} className="group flex w-full items-center gap-2 px-4 pb-1 pt-2.5 text-left text-[13px] text-slate-500 hover:text-accent-text">
                        <span className="font-semibold">{f.name}</span>
                        <span className="tabular-nums">{f.exercises.length}</span>
                        {catalog.familiesByKey.get(f.key)?.enabled === false && <Off />}
                        <EditHint />
                      </button>
                      {f.exercises.map((e) => <ExerciseRow key={e.id} e={e} catalog={catalog} poster={posters.get(e.id)} onOpen={onOpen} />)}
                    </div>
                  ))}
                  {/* Beside the variations, not part of the last one. */}
                  {m.loose.length > 0 && m.families.length > 0 && <p className="px-4 pb-1 pt-2.5 text-[13px] font-semibold text-slate-500">No movement</p>}
                  {m.loose.map((e) => <ExerciseRow key={e.id} e={e} catalog={catalog} poster={posters.get(e.id)} onOpen={onOpen} />)}
                </div>
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}

/** One exercise: its picture (or the app's placeholder), the other muscles it works, and its rest. */
export function ExerciseRow({ e, catalog, poster, note, onOpen }: { e: ContentExercise; catalog: Catalog; poster?: string; /** Said instead of the other muscles, where the row stands alone. */ note?: string; onOpen: (id: string) => void }) {
  const others = e.secondary_muscle_ids.map((id) => catalog.musclesById.get(id)?.name).filter(Boolean).join(', ');
  const own = ownCollection(e, catalog);
  const collection = !own && e.primary_muscle_id && e.collection_id ? catalog.musclesById.get(e.collection_id)?.name : null;
  // Under its collection, no heading says which muscle it works.
  const main = own && e.primary_muscle_id ? catalog.musclesById.get(e.primary_muscle_id)?.name : null;
  const line = note ?? [
    main && `${e.trains_tagged_muscle ? 'Counts toward' : 'Works'} ${main}`,
    others && (e.primary_muscle_id ? `Also works ${others}` : others),
    collection,
    e.kind_raw === 'normal' && !e.trains_tagged_muscle && (e.primary_muscle_id || others) && "Doesn't count toward its muscles",
  ].filter(Boolean).join(' · ');
  const equipment = e.equipment === 'none' ? 'Bodyweight' : e.equipment ? equipmentLabel(e.equipment) : null;
  return (
    <button type="button" onClick={() => onOpen(e.id)} className="flex min-h-[52px] w-full items-center gap-3 px-4 py-1.5 text-left hover:bg-slate-50">
      {poster ? (
        <img src={poster} alt="" className="size-9 shrink-0 rounded-[10px] border border-slate-200 object-cover" />
      ) : (
        <SlotPlaceholder size={36} />
      )}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-[15px] font-semibold leading-5">
          {e.name}
          {!e.enabled && <Off />}
        </span>
        {line && <span className="block truncate text-[13px] leading-[18px] text-slate-500">{line}</span>}
      </span>
      <span className="shrink-0 text-right text-[13px] leading-[18px] text-slate-500">
        <span className="block">{equipment ?? <span className="font-semibold text-amber-700">No equipment</span>}</span>
        {e.default_rest_seconds > 0 && <span className="block tabular-nums">{formatRest(e.default_rest_seconds)} rest</span>}
      </span>
    </button>
  );
}

const Off = () => <span className="rounded-full bg-slate-100 px-2 text-[13px] font-semibold leading-[18px] text-slate-500">Off</span>;

const EditHint = () => <Icon name="edit" size={13} className="text-slate-300 group-hover:text-accent-text" />;
