import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, SheetBar } from '../../components/appUi';
import { EQUIPMENT_OPTIONS, equipmentLabel, useCatalog, type Catalog, type ContentExercise } from '../../lib/content';
import { supabase } from '../../lib/supabase';
import { REGION_LABEL, regionOf } from '../../lib/regions';
import { Pill, Segmented } from '../programs/dayParts';
import { addVideos } from './data';

type Show = 'todo' | 'done';
const KIND_WORD: Record<string, string> = { warmup: 'Warm-up', cooldown: 'Stretch' };
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Which default exercises have been filmed. Sorted by equipment, so everything at one station is together. */
export default function FilmingList() {
  const { catalog, error } = useCatalog();
  const nav = useNavigate();
  const [filmed, setFilmed] = useState<Set<string> | null>(null);
  /** Exercises whose demo is in the app already. They need no tick. */
  const [live, setLive] = useState<Set<string>>(new Set());
  /** The video already planned for an exercise. */
  const [planned, setPlanned] = useState<Map<string, string>>(new Map());
  const [show, setShow] = useState<Show>('todo');
  const [query, setQuery] = useState('');
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const [f, m, v] = await Promise.all([
        supabase.from('marketing_filmed').select('exercise_id'),
        supabase.from('default_exercise_media').select('exercise_id, storage_path'),
        supabase.from('marketing_videos').select('id, exercise_id').not('exercise_id', 'is', null),
      ]);
      const bad = f.error ?? m.error ?? v.error;
      if (bad) setFailure(`Failed to load: ${bad.message}`);
      setLive(new Set((m.data ?? []).filter((r) => r.storage_path).map((r) => r.exercise_id)));
      setPlanned(new Map((v.data ?? []).map((r) => [r.exercise_id, r.id])));
      if (!f.error) setFilmed(new Set((f.data ?? []).map((r) => r.exercise_id)));
    })();
  }, []);

  const groups = useMemo(() => {
    if (!catalog || !filmed) return [];
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const rows = catalog.exercises.filter((e) => {
      const done = filmed.has(e.id) || live.has(e.id);
      const text = `${e.name} ${about(e, catalog)} ${equipmentLabel(e.equipment)}`.toLowerCase();
      return done === (show === 'done') && words.every((w) => text.includes(w));
    });
    return [...EQUIPMENT_OPTIONS.map((o) => ({ value: o.value as string | null, label: o.label })), { value: null, label: 'No equipment set' }]
      .map((o) => ({ ...o, rows: rows.filter((e) => (e.equipment ?? null) === o.value).sort((a, b) => a.name.localeCompare(b.name)) }))
      .filter((g) => g.rows.length);
  }, [catalog, filmed, live, show, query]);

  if (error || (failure && !filmed)) return <div className="p-8 text-red-600">{failure ?? `Failed to load: ${error}`}</div>;
  if (!catalog || !filmed) return <div className="p-8 text-slate-400">Loading…</div>;

  const total = catalog.exercises.length;
  const done = catalog.exercises.filter((e) => filmed.has(e.id) || live.has(e.id)).length;

  async function mark(e: ContentExercise, on: boolean) {
    const flip = (to: boolean) => setFilmed((s) => {
      const next = new Set(s);
      if (to) next.add(e.id);
      else next.delete(e.id);
      return next;
    });
    flip(on);
    const { error } = on
      ? await supabase.from('marketing_filmed').upsert({ exercise_id: e.id })
      : await supabase.from('marketing_filmed').delete().eq('exercise_id', e.id);
    if (error) flip(!on);
    setFailure(error ? `Couldn't save ${e.name}: ${error.message}` : null);
  }

  async function plan(e: ContentExercise) {
    const already = planned.get(e.id);
    if (already) return nav(`/videos/${already}`);
    try {
      const [video] = await addVideos([{
        title: `${e.name}: one tip`, kind: 'tip', stage: 'film', exercise_id: e.id,
        shots: ['Side view, full reps', 'Front view, full reps', 'Close-up of the part your tip is about'].map((text) => ({ text, done: false })),
      }]);
      nav(`/videos/${video.id}`);
    } catch (err) {
      setFailure(`Couldn't plan it: ${message(err)}`);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <SheetBar title="To film" closeIcon="back" onClose={() => nav('/videos')} />
      <div className="flex-1 overflow-y-auto px-4 pb-16 pt-2">
        <div className="mx-auto flex max-w-xl flex-col gap-5">
          <div className="flex flex-col gap-2 rounded-[20px] bg-slate-100 p-4">
            <p className="text-[17px] font-semibold">{done} of {total} filmed</p>
            <div className="h-2.5 overflow-hidden rounded-full bg-slate-300"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${(done / total) * 100}%` }} /></div>
            <p className="text-[13px] leading-[18px] text-slate-500">Film each one once and use it twice: as the demo in the app, and in a post. Ticking one only keeps track. Add its video to the app from the Exercises page.</p>
          </div>

          {failure && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-[15px] text-red-600">{failure}</p>}

          <Segmented label="Show" value={show} onChange={setShow} options={[{ value: 'todo', label: 'Still to film' }, { value: 'done', label: 'Filmed' }]} />

          <label className="flex h-[52px] shrink-0 items-center gap-3 rounded-2xl bg-slate-100 px-4 focus-within:ring-[1.5px] focus-within:ring-accent">
            <Icon name="search" size={19} className="text-slate-500" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search exercises" placeholder="Name, muscle or equipment" className="min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-slate-400" />
          </label>

          {groups.length === 0 && <p className="py-8 text-center text-[15px] text-slate-500">{query ? 'No exercises match.' : show === 'done' ? 'Nothing filmed yet. Tick one off and it moves here.' : 'Every exercise is filmed.'}</p>}

          {groups.map((g) => (
            <section key={g.label} aria-label={g.label} className="flex flex-col gap-2">
              <h2 className="text-[15px] font-semibold text-slate-500">{g.label} <span className="font-normal tabular-nums">{g.rows.length}</span></h2>
              <div className="overflow-hidden rounded-[20px] border border-slate-200">
                {g.rows.map((e, i) => {
                  const on = filmed.has(e.id) || live.has(e.id);
                  return (
                    <div key={e.id} className={`flex items-center gap-2 pr-3 ${i ? 'border-t border-slate-200' : ''}`}>
                      <button type="button" role="checkbox" aria-checked={on} disabled={live.has(e.id)} onClick={() => mark(e, !on)} className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left enabled:hover:bg-slate-50">
                        <span className={`grid size-7 shrink-0 place-items-center rounded-full ${on ? 'bg-accent text-ink' : 'border-2 border-slate-300'}`}>{on && <Icon name="check" size={15} width={3} />}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[17px] leading-[23px]">{e.name}</span>
                          <span className="block text-[13px] leading-[18px] text-slate-500">{live.has(e.id) ? 'In the app' : about(e, catalog)}</span>
                        </span>
                      </button>
                      <Pill onPress={() => plan(e)}>{planned.has(e.id) ? 'See plan' : 'Plan a post'}</Pill>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Warm-up or stretch, and what it trains. */
function about(e: ContentExercise, catalog: Catalog): string {
  const region = regionOf(e.primary_groups_raw);
  const where = e.primary_muscle_id ?? e.collection_id;
  return [KIND_WORD[e.kind_raw], where ? catalog.musclesById.get(where)?.name : region && REGION_LABEL[region]].filter(Boolean).join(' · ');
}
