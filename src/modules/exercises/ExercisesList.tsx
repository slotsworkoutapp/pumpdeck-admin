import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCatalog } from '../../lib/content';
import { validateCatalog } from './validate';
import ExerciseTree from './ExerciseTree';
import { usePosters } from './usePosters';
import { GROUP_ORDER, GROUP_COLORS } from '../../lib/bodymap';
import { BODY_REGIONS, REGION_GROUPS, REGION_LABEL, type BodyRegion } from '../../lib/regions';
import { BodyCrop } from '../../components/BodyCrop';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/// Always exactly one — there is no "all". Every exercise is a workout, a
/// warm-up or a stretch, so an unfiltered list is three unrelated things
/// interleaved rather than a useful view of any of them. 'cooldown' shows as
/// Stretch, the same rename the app and the editor use.
const KIND_FILTERS: { value: string; label: string }[] = [
  { value: 'normal', label: 'Workout' },
  { value: 'warmup', label: 'Warm-up' },
  { value: 'cooldown', label: 'Stretch' },
  // Not a fourth kind — a narrowing. An exercise tagged both already appears
  // under Warm-up AND under Stretch (the filter reads also_kind_raw too), so
  // nothing here is otherwise hidden. This is the only way to see WHICH ones
  // carry the pair, which is the thing you'd audit it for.
  { value: 'warmup+cooldown', label: 'Warm-up & Stretch' },
];

export default function ExercisesList() {
  const { catalog, error, loading } = useCatalog();
  const nav = useNavigate();
  const [showIssues, setShowIssues] = useState(false);
  const [groupFilter, setGroupFilter] = useState<string | null>(null);
  /// Opens on Workout: it's the overwhelming majority of the catalog and what
  /// you're looking at unless you came here specifically for the others.
  const [kindFilter, setKindFilter] = useState<string>('normal');
  const posters = usePosters();

  const issues = useMemo(() => (catalog ? validateCatalog(catalog) : []), [catalog]);
  /// Filter chips: the eight muscle groups, then every collection the catalog
  /// defines.
  ///
  /// Collections were one lumped "Focus" chip, which hid what was actually in
  /// there — Mobility, Plyometrics and Conditioning are as different from each
  /// other as chest is from legs. They're read from the catalog rather than
  /// listed here, so adding one in the Muscles editor gives it a chip with no
  /// code change.
  ///
  /// There was a hardcoded Cardio chip here too, filtering on the cardio
  /// exercise TYPE, from when cardio had no collection to be filed under. Cardio
  /// is a real collection now, so it arrives through `focuses` like the rest and
  /// the hardcoded one rendered a SECOND identical chip. Both filtered the same
  /// ten exercises, since every cardio-typed exercise is in the collection.
  const chips = useMemo(() => {
    const FOCUS_EMOJI: Record<string, string> = {
      Mobility: '🧘', Plyometrics: '⚡', Conditioning: '🔥',
      Cardio: '🏃', Power: '💥',
    };
    const groups = GROUP_ORDER.map((g) => ({
      value: g, label: cap(g), color: GROUP_COLORS[g] ?? '#606873', map: g, emoji: '',
    }));
    const focuses = (catalog?.muscles ?? [])
      .filter((m) => m.group_raw === 'focus' && m.enabled !== false)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((m) => ({
        value: `focus:${m.id}`,
        label: m.name,
        color: m.color_hex ?? '#606873',
        map: null as string | null,
        emoji: FOCUS_EMOJI[m.name] ?? '✨',
      }));
    // Only warm-ups and stretches are filed by region.
    const regions = kindFilter === 'normal' ? [] : BODY_REGIONS.map((r) => ({
      value: r as string, label: REGION_LABEL[r], color: 'var(--color-accent-text)', map: null as string | null, emoji: '',
    }));
    return [...regions, ...groups, ...focuses];
  }, [catalog, kindFilter]);


  const errorCount = issues.filter((i) => i.severity === 'error').length;

  if (loading) return <div className="p-8 text-slate-400">Loading catalog…</div>;
  if (error) return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  if (!catalog) return null;

  return (
    <div className="p-6">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Exercises</h1>
          <p className="text-sm text-slate-500">
            {catalog.exercises.length} exercises · {catalog.families.length} variations ·{' '}
            {catalog.muscles.length} muscles
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowIssues((v) => !v)}
            className={`rounded-lg px-3 py-2 text-sm font-semibold ${
              errorCount ? 'bg-red-50 text-red-700' : issues.length ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {errorCount ? `${errorCount} errors` : issues.length ? `${issues.length} warnings` : 'All checks pass'}
            {issues.length ? (showIssues ? ' ▲' : ' ▼') : ' ✓'}
          </button>
          <Link
            to="/muscles/new"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
          >
            + Muscle
          </Link>
          <Link
            to="/variations/new"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
          >
            + Variation
          </Link>
          <Link
            to="/exercises/new"
            className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            + New exercise
          </Link>
        </div>
      </div>

      {showIssues && issues.length > 0 && (
        <div className="mb-4 max-h-64 overflow-auto rounded-xl border border-slate-200 bg-white">
          <ul className="divide-y divide-slate-100 text-sm">
            {issues.map((i, idx) => (
              <li key={idx} className="flex items-start gap-3 px-4 py-2">
                <span
                  className={`mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                    i.severity === 'error' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {i.severity}
                </span>
                <span className="font-medium text-slate-700">{i.entity}</span>
                <span className="text-slate-500">{i.message}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* A second axis, not more chips in the same row. Group answers "where on
          the body", kind answers "when in the session" — combining them is the
          question worth asking here: are there any chest warm-ups at all? */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Type</span>
        {KIND_FILTERS.map((k) => {
          const active = kindFilter === k.value;
          return (
            <button
              key={k.label}
              // No toggling off — that would be "all" by another route.
              onClick={() => {
                setKindFilter(k.value);
                if (k.value === 'normal' && groupFilter && groupFilter in REGION_LABEL) setGroupFilter(null);
              }}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                active ? 'bg-accent-tint text-accent-text' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {k.label}
            </button>
          );
        })}
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {chips.map((c) => {
              const active = groupFilter === c.value;
              const color = c.color;
              return (
                <button
                  key={c.value}
                  onClick={() => setGroupFilter(active ? null : c.value)}
                  style={active ? { borderColor: color, backgroundColor: `color-mix(in srgb, ${color} 7%, transparent)` } : undefined}
                  className={`flex w-20 flex-col items-center rounded-xl border px-2 py-2 transition ${
                    active ? '' : 'border-slate-200 bg-white opacity-70 hover:opacity-100'
                  }`}
                >
                  {c.map ? (
                    <img src={`/maps/${c.map}.svg`} alt="" className="h-14 w-full object-contain" />
                  ) : c.value in REGION_LABEL ? (
                    <BodyCrop muscles={catalog.muscles.filter((m) => REGION_GROUPS[c.value as BodyRegion].includes(m.group_raw))} side="front" size={56} />
                  ) : (
                    <div className="flex h-14 w-full items-center justify-center text-3xl">{c.emoji}</div>
                  )}
                  <span className="mt-1 text-center text-xs font-semibold leading-tight" style={active ? { color } : { color: '#606873' }}>{c.label}</span>
                </button>
              );
            })}
          </div>
          <ExerciseTree
            catalog={catalog}
            posters={posters}
            groupFilter={groupFilter}
            kindFilter={kindFilter}
            onOpen={(id) => nav(`/exercises/${id}`)}
            onOpenMuscle={(id) => nav(`/muscles/${id}`)}
            onOpenVariation={(key) => nav(`/variations/${key}`)}
          />
    </div>
  );
}
