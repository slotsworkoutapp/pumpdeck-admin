import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '../../components/appUi';
import { GROUP_ORDER } from '../../lib/bodymap';
import { kindsOf, equipmentLabel, useCatalog, type Catalog, type ContentExercise } from '../../lib/content';
import { ownCollection } from '../../lib/filing';
import { BODY_REGIONS, REGION_GROUPS, REGION_LABEL, regionOf, type BodyRegion } from '../../lib/regions';
import { Segmented } from '../programs/dayParts';
import { cap } from './editor/form';
import ExerciseTree, { ExerciseRow } from './ExerciseTree';
import { CollectionPicture, FilingPicture } from './pictures';
import { usePosters } from './usePosters';
import { validateCatalog } from './validate';

/// Always exactly one, never "all": a workout, a warm-up and a stretch are
/// unrelated things, not one useful list. 'cooldown' shows as Stretch, as in
/// the app. 'several' isn't a fourth kind but a narrowing: an exercise used as
/// two or three already shows under each, and this is the only way to see
/// which ones those are.
type Kind = 'normal' | 'warmup' | 'cooldown' | 'several';
const KINDS: { value: Kind; label: string }[] = [
  { value: 'normal', label: 'Workout' },
  { value: 'warmup', label: 'Warm-up' },
  { value: 'cooldown', label: 'Stretch' },
  { value: 'several', label: 'More than one' },
];
const isKind = (e: ContentExercise, kind: Kind) => (kind === 'several' ? !!e.also_kind_raw : kindsOf(e).includes(kind));
const KIND_WORD: Record<string, string> = { normal: 'Workout', warmup: 'Warm-up', cooldown: 'Stretch' };

/** Where you were, for when you come back from editing one. */
const place: { kind: Kind; filing: string | null; query: string; scroll: number } = { kind: 'normal', filing: null, query: '', scroll: 0 };
const scroller = () => document.querySelector('main');

export default function ExercisesList() {
  const { catalog, error, loading } = useCatalog();
  const nav = useNavigate();
  const [kind, setKind] = useState(place.kind);
  const [filing, setFiling] = useState(place.filing);
  const [query, setQuery] = useState(place.query);
  const posters = usePosters();
  Object.assign(place, { kind, filing, query });

  useLayoutEffect(() => {
    if (!catalog) return;
    scroller()?.scrollTo(0, place.scroll);
    place.scroll = 0;
  }, [catalog]);

  const found = useMemo(() => (catalog && query.trim() ? search(catalog, query) : null), [catalog, query]);
  const filings = useMemo(() => (catalog ? filingsOf(catalog, kind) : []), [catalog, kind]);

  if (loading) return <div className="p-8 text-slate-400">Loading…</div>;
  if (error || !catalog) return <div className="p-8 text-red-600">Failed to load: {error}</div>;

  function open(path: string) {
    place.scroll = scroller()?.scrollTop ?? 0;
    nav(path);
  }
  const openExercise = (id: string) => open(`/exercises/${id}`);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 p-6 pb-16">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-9 tracking-tight">Exercises</h1>
          <p className="text-[15px] text-slate-500">
            {catalog.exercises.length} that every new account starts with. {posters.size ? `${posters.size} have` : 'None have'} a picture yet.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Link to="/exercises/new" className="flex h-11 items-center gap-2 rounded-full bg-slate-900 px-5 text-[15px] font-semibold text-white hover:bg-slate-700">
            <Icon name="plus" size={16} width={2.5} />
            New exercise
          </Link>
          <MoreMenu />
        </div>
      </div>

      <Problems catalog={catalog} />

      <label className="flex h-[52px] items-center gap-3 rounded-2xl bg-slate-100 px-4 focus-within:ring-[1.5px] focus-within:ring-accent">
        <Icon name="search" size={19} className="text-slate-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
          aria-label="Search exercises"
          placeholder="Search by name, muscle, movement or equipment"
          className="min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-slate-400"
        />
        {query && (
          <button type="button" aria-label="Clear search" onClick={() => setQuery('')} className="grid size-8 place-items-center rounded-full text-slate-500 hover:bg-slate-200">
            <Icon name="close" size={15} width={2.5} />
          </button>
        )}
      </label>

      {found ? (
        <section aria-label="Search results" className="flex flex-col gap-3">
          <p className="text-[15px] text-slate-500">{!found.length ? 'No exercises match. Try fewer words.' : found.length === 1 ? '1 exercise' : `${found.length} exercises`}</p>
          {found.length > 0 && (
            <div className="overflow-hidden rounded-[20px] border border-slate-200 bg-white py-1.5">
              {found.map((e) => <ExerciseRow key={e.id} e={e} catalog={catalog} poster={posters.get(e.id)} note={whereFiled(e, catalog).join(' · ')} onOpen={openExercise} />)}
            </div>
          )}
        </section>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            <div className="flex">
              <Segmented
                label="Type"
                value={kind}
                options={KINDS}
                onChange={(k) => {
                  setKind(k);
                  if (filing && !filingsOf(catalog, k).some((f) => f.value === filing)) setFiling(null);
                }}
              />
            </div>
            <div role="group" aria-label="Show only" className="flex flex-wrap gap-1.5">
              <Chip label="All" on={!filing} onPress={() => setFiling(null)} />
              {filings.map((f) => <Chip key={f.value} label={f.label} picture={f.picture} on={filing === f.value} onPress={() => setFiling(filing === f.value ? null : f.value)} />)}
            </div>
          </div>
          <ExerciseTree
            catalog={catalog}
            posters={posters}
            groupFilter={filing}
            kindFilter={kind}
            onOpen={openExercise}
            onOpenMuscle={(id) => open(`/muscles/${id}`)}
            onOpenVariation={(key) => open(`/variations/${key}`)}
          />
        </>
      )}
    </div>
  );
}

/** The places this kind's exercises are filed: body regions, muscle groups, then collections. Only ones with something in them. */
function filingsOf(catalog: Catalog, kind: Kind): { value: string; label: string; picture: ReactNode }[] {
  const has = new Set<string>();
  for (const e of catalog.exercises) {
    if (!isKind(e, kind)) continue;
    if (e.collection_id) has.add(`focus:${e.collection_id}`);
    // A collection's own exercise isn't under its muscles (ExerciseTree).
    if (ownCollection(e, catalog)) continue;
    const muscle = e.primary_muscle_id && catalog.musclesById.get(e.primary_muscle_id);
    // As a warm-up or stretch, the body areas it's filed under say more than its muscle.
    if (muscle && (kind === 'normal' || !e.primary_groups_raw?.length)) has.add(muscle.group_raw);
    else if (kind !== 'normal') {
      const region = regionOf(e.primary_groups_raw);
      if (region) has.add(region);
      // An upper body stretch shows under Chest too.
      for (const g of region ? REGION_GROUPS[region] : (e.primary_groups_raw ?? [])) has.add(g);
    }
  }
  const body = (value: string, label: string) => ({ value, label, picture: <FilingPicture filing={value} catalog={catalog} size={26} /> });
  return [
    ...BODY_REGIONS.map((r) => body(r, REGION_LABEL[r])),
    ...GROUP_ORDER.map((g) => body(g, cap(g))),
    ...catalog.muscles.filter((m) => m.group_raw === 'focus').map((m) => ({ value: `focus:${m.id}`, label: m.name, picture: <CollectionPicture collection={m} size={24} /> })),
  ].filter((f) => has.has(f.value));
}

/** "Upper Chest · Incline Press", for a row that isn't under its headings. */
function whereFiled(e: ContentExercise, catalog: Catalog): string[] {
  const region = regionOf(e.primary_groups_raw);
  return [
    // A plain workout exercise doesn't need saying.
    ...(e.kind_raw === 'normal' && !e.also_kind_raw ? [] : kindsOf(e).map((k) => KIND_WORD[k])),
    e.primary_muscle_id && catalog.musclesById.get(e.primary_muscle_id)?.name,
    !e.primary_muscle_id && (region ? REGION_LABEL[region as BodyRegion] : e.primary_groups_raw?.map(cap).join(', ')),
    e.collection_id && catalog.musclesById.get(e.collection_id)?.name,
    e.movement_family_key && catalog.familiesByKey.get(e.movement_family_key)?.display_name,
  ].filter((x): x is string => !!x);
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, '');

/** Every type at once. All the words have to be somewhere on the exercise; names that match come first. */
function search(catalog: Catalog, query: string): ContentExercise[] {
  const words = plain(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  const has = (text: string) => words.every((w) => text.includes(w));
  const rank = (e: ContentExercise) => {
    const name = plain(e.name);
    if (has(name)) return name.startsWith(words[0]) ? 0 : 1;
    const group = e.primary_muscle_id ? (catalog.musclesById.get(e.primary_muscle_id)?.group_raw ?? '') : '';
    const equipment = e.equipment === 'none' ? 'bodyweight' : e.equipment ? equipmentLabel(e.equipment) : '';
    // Warm-ups and stretches have no main muscle, only a list of what they reach.
    const reached = e.primary_muscle_id ? [] : e.secondary_muscle_ids.map((id) => catalog.musclesById.get(id)?.name ?? '');
    return has(plain([e.name, ...whereFiled(e, catalog), ...reached, group, equipment].join(' '))) ? 2 : 3;
  };
  return catalog.exercises
    .map((e) => ({ e, rank: rank(e) }))
    .filter((x) => x.rank < 3)
    .sort((a, b) => a.rank - b.rank || a.e.name.localeCompare(b.e.name))
    .map((x) => x.e);
}

function Chip({ label, picture, on, onPress }: { label: string; picture?: ReactNode; on: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPress}
      className={`flex h-9 items-center gap-1.5 rounded-full border-[1.5px] text-[15px] ${picture ? 'pl-1.5 pr-3' : 'px-4'} ${on ? 'border-accent bg-selected font-semibold' : 'border-transparent bg-slate-100 hover:bg-slate-200'}`}
    >
      {picture}
      {label}
    </button>
  );
}

/** Making a muscle or a variation: rarer than an exercise, so a step away. */
function MoreMenu() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', away);
    return () => {
      window.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', away);
    };
  }, [open]);
  const item = 'block px-4 py-2.5 text-[15px] hover:bg-slate-100';
  return (
    <div ref={box} className="relative">
      <button type="button" aria-label="More to add" aria-expanded={open} onClick={() => setOpen(!open)} className="grid size-11 place-items-center rounded-full border border-slate-200 text-xs font-bold hover:bg-slate-100">•••</button>
      {open && (
        <div className="absolute right-0 top-[52px] z-20 w-48 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 shadow-lg">
          <Link to="/muscles/new" className={item}>New muscle</Link>
          <Link to="/muscles/new?collection" className={item}>New collection</Link>
          <Link to="/variations/new" className={item}>New movement</Link>
        </div>
      )}
    </div>
  );
}

/** What's wrong with the catalog. Nothing at all when nothing is. */
function Problems({ catalog }: { catalog: Catalog }) {
  const issues = useMemo(() => validateCatalog(catalog), [catalog]);
  if (!issues.length) return null;
  const bad = issues.some((i) => i.severity === 'error');
  return (
    <details className={`group rounded-[20px] ${bad ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'}`}>
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-2 px-4 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
        <span className="flex-1">{issues.length === 1 ? '1 thing to fix' : `${issues.length} things to fix`}</span>
        <Icon name="next" size={14} width={2.5} className="transition-transform group-open:rotate-90" />
      </summary>
      <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto px-4 pb-4 text-[15px] leading-5">
        {issues.map((i, n) => <li key={n}><span className="font-semibold">{i.entity}: </span>{i.message}</li>)}
      </ul>
    </details>
  );
}
