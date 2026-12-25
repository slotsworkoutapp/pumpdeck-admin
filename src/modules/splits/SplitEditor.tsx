import { useCallback, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Icon, Row, RowGroup, Section, SheetBar, SidePanel, SwitchRow, Tile } from '../../components/appUi';
import { BodyPair } from '../../components/BodyCrop';
import { GROUPS, groupsForMuscles, musclesForGroups, orderedMuscles, type PickMuscle } from '../../components/MusclePicker';
import { supabase } from '../../lib/supabase';
import { useCatalog, useLockedPrograms, useRecipes, useSplits, type Catalog, type ContentRecipe, type ContentSplit, type SplitDay } from '../../lib/content';
import { GROUP_LABEL } from '../../lib/coverage';
import { LENGTHS, slotInfo, useDayPlans, type DayPlan } from '../../lib/dayPlans';
import { SlotPicture } from '../recipes/dayParts';
import { byWeekday, WEEKDAY_NAME, WEEKDAYS, WeekStrip } from './week';

/** One split: its name, and its week a card per training day. */
export default function SplitEditor() {
  const { key } = useParams();
  const { splits, error: e1 } = useSplits();
  const { recipes, error: e2 } = useRecipes();
  const { catalog, error: e3 } = useCatalog();
  const { plans, error: e4 } = useDayPlans();
  const { locks, error: e5 } = useLockedPrograms();
  const error = e1 ?? e2 ?? e3 ?? e4 ?? e5;
  if (error) return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  if (!splits || !recipes || !catalog || !plans || !locks) return <div className="p-8 text-slate-400">Loading…</div>;
  // The "new" route has no `:key`.
  const split = key ? splits.find((s) => s.key === key) : null;
  if (split === undefined) return <div className="p-8 text-slate-500">This split doesn't exist any more.</div>;
  const programs = split ? Object.keys(locks).filter((id) => id.startsWith(`${split.key}|`)).length : 0;
  return <Editor key={key ?? 'new'} split={split} splits={splits} recipes={recipes} catalog={catalog} plans={plans} programs={programs} />;
}

type Form = { display_name: string; blurb: string; enabled: boolean; days: SplitDay[] };
const NUMBER = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];

/** "6-day Push / Pull" → "sixDayPushPull": the id the app knows the split by.
    Letters and numbers only, starting with a letter, and never changed later. */
function newKey(name: string, taken: string[]): string {
  const words = name.replace(/[1-7]/g, (n) => ` ${NUMBER[Number(n)]} `).split(/[^a-zA-Z0-9]+/).filter(Boolean);
  const joined = words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w.toLowerCase())).join('');
  const base = /^[a-z]/i.test(joined) ? joined : `split${joined}`;
  let key = base;
  for (let n = 2; taken.includes(key); n++) key = `${base}V${n}`;
  return key;
}

const shape = (days: SplitDay[]) => JSON.stringify([...days].sort(byWeekday).map((d) => [d.weekday, d.day_type]));

function Editor({ split, splits, recipes, catalog, plans, programs }: { split: ContentSplit | null; splits: ContentSplit[]; recipes: ContentRecipe[]; catalog: Catalog; plans: DayPlan[]; programs: number }) {
  const nav = useNavigate();
  const all = orderedMuscles(catalog.muscles);
  const [start] = useState<Form>(() => ({
    display_name: split?.display_name ?? '',
    blurb: split?.blurb ?? '',
    enabled: split?.enabled ?? true,
    days: split?.day_assignments ?? [],
  }));
  const [form, setForm] = useState(start);
  const [panel, setPanel] = useState<{ kind: 'day' | 'muscles'; index: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closePanel = useCallback(() => setPanel(null), []);

  const put = (change: Partial<Form>) => setForm((f) => ({ ...f, ...change }));
  const setDay = (i: number, change: Partial<SplitDay>) => setForm((f) => ({ ...f, days: f.days.map((d, j) => (j === i ? { ...d, ...change } : d)) }));
  /** A day saved before muscles were chosen one by one has only groups. */
  const musclesOf = (d: SplitDay) => d.muscles ?? musclesForGroups(all, d.groups);
  const recipeOf = (d: SplitDay) => recipes.find((r) => r.day_type === d.day_type);
  const withMuscles = (ids: string[]) => ({ muscles: ids, groups: groupsForMuscles(all, ids) });

  const changed = JSON.stringify(form) !== JSON.stringify(start);
  const weekChanged = programs > 0 && shape(form.days) !== shape(start.days);
  const missing = !form.display_name.trim() ? 'Give it a name.' : !form.days.length ? 'Pick at least one day.' : null;

  function pressWeekday(weekday: number) {
    const at = form.days.findIndex((d) => d.weekday === weekday);
    if (at >= 0) return document.getElementById(`day-${weekday}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    put({ days: [...form.days, { weekday, day_name: '', day_type: null, groups: [], muscles: [] }] });
    setPanel({ kind: 'day', index: form.days.length });
  }

  /** Onto a day that's taken, the two trade places. */
  function moveDay(i: number, weekday: number) {
    const from = form.days[i].weekday;
    put({ days: form.days.map((d, j) => (j === i ? { ...d, weekday } : d.weekday === weekday ? { ...d, weekday: from } : d)) });
  }

  /** The workout for a day. Its name and muscles follow, unless you've set your own. */
  function pickRecipe(i: number, r: ContentRecipe) {
    const d = form.days[i];
    const ownName = d.day_name.trim() && d.day_name !== recipeOf(d)?.display_name;
    const like = splits.flatMap((s) => s.day_assignments).find((x) => x.day_type === r.day_type);
    const muscles = like
      ? musclesOf(like)
      : musclesForGroups(all, r.slots.map((s) => slotInfo({ familyKey: s.family_key, muscleId: s.muscle_id }, catalog).group).filter((g) => g !== null));
    setDay(i, { day_type: r.day_type, ...(ownName ? {} : { day_name: r.display_name }), ...(musclesOf(d).length ? {} : withMuscles(muscles)) });
    setPanel(null);
  }

  async function save() {
    setSaving(true);
    setError(null);
    const payload = {
      display_name: form.display_name.trim(),
      blurb: form.blurb.trim() || null,
      // The app offers a split for exactly the days it trains.
      min_days: form.days.length,
      max_days: form.days.length,
      enabled: form.enabled,
      day_assignments: [...form.days].sort((a, b) => a.weekday - b.weekday),
    };
    const table = supabase.from('content_split_templates');
    const { error } = split
      ? await table.update(payload).eq('key', split.key)
      : await table.insert({ key: newKey(form.display_name, splits.map((s) => s.key)), sort_order: Math.max(0, ...splits.map((s) => s.sort_order)) + 1, ...payload });
    setSaving(false);
    if (error) setError(error.message);
    else nav('/splits');
  }

  async function del() {
    if (!split || !confirm(`Delete "${split.display_name}"? This can't be undone.`)) return;
    setSaving(true);
    const { error } = await supabase.from('content_split_templates').delete().eq('key', split.key);
    setSaving(false);
    if (error) setError(error.message);
    else nav('/splits');
  }

  const open = panel && form.days[panel.index];
  return (
    <div className="flex h-full flex-col">
      <SheetBar
        title={split ? form.display_name || 'Split' : 'New split'}
        closeIcon="back"
        onClose={() => (!changed || confirm('Leave without saving your changes?')) && nav('/splits')}
        actionLabel={saving ? 'Saving…' : 'Save'}
        actionDisabled={saving || !changed || !!missing}
        onAction={save}
      />
      <div className="@container flex-1 overflow-y-auto px-6 pb-16 pt-2">
        <div className="mx-auto flex max-w-5xl flex-col gap-7">
          {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-[15px] text-red-600">{error}</p>}
          {weekChanged && (
            <p className="rounded-2xl bg-amber-50 px-4 py-3 text-[15px] text-amber-800">
              This split has {programs} saved {programs === 1 ? 'program' : 'programs'} built on the old week. After saving, reset {programs === 1 ? 'it' : 'them'} in Program preview and review again.
            </p>
          )}

          <Section title="Name" note={changed ? missing : null}>
            <RowGroup>
              <TextRow label="Name" value={form.display_name} placeholder="4-day Upper / Lower" onChange={(v) => put({ display_name: v })} strong />
              <TextRow label="Description" value={form.blurb} placeholder="A few words on who it suits" onChange={(v) => put({ blurb: v })} />
            </RowGroup>
          </Section>

          <Section title={`Week · ${form.days.length} ${form.days.length === 1 ? 'day' : 'days'}`} note="Tap a white day to train on it. People can move the days around when they choose this split.">
            <div className="rounded-[20px] bg-slate-100 px-5 py-4 [&_.bg-slate-100]:bg-white">
              <span className="mx-auto block max-w-md"><WeekStrip on={form.days.map((d) => d.weekday)} size={42} onPress={pressWeekday} /></span>
            </div>
          </Section>

          <div className="grid gap-3 @lg:grid-cols-2 @4xl:grid-cols-3">
            {form.days
              .map((day, index) => ({ day, index, weekday: day.weekday }))
              .sort(byWeekday)
              .map(({ day, index }) => (
                <DayCard
                  key={day.weekday}
                  day={day}
                  muscles={musclesOf(day)}
                  total={all.length}
                  recipe={recipeOf(day)}
                  plans={plans.filter((p) => p.day_type === day.day_type)}
                  catalog={catalog}
                  onMove={(w) => moveDay(index, w)}
                  onName={(day_name) => setDay(index, { day_name })}
                  onDay={() => setPanel({ kind: 'day', index })}
                  onMuscles={() => setPanel({ kind: 'muscles', index })}
                  onRemove={() => put({ days: form.days.filter((_, j) => j !== index) })}
                />
              ))}
          </div>

          <RowGroup>
            <SwitchRow title="In the app" subtitle="Off hides it when people choose a split" value={form.enabled} onChange={(v) => put({ enabled: v })} />
            {split && <Row title="Delete split" destructive chevron={false} onPress={del} />}
          </RowGroup>
        </div>
      </div>

      {panel?.kind === 'day' && open && (
        <SidePanel title={`${WEEKDAY_NAME[open.weekday]}'s workout`} onClose={closePanel}>
          <div className="flex-1 overflow-y-auto p-4 pb-12">
            <RowGroup>
              {recipes.map((r) => {
                const groups = [...new Set(r.slots.map((s) => slotInfo({ familyKey: s.family_key, muscleId: s.muscle_id }, catalog).group))].filter((g) => g !== null);
                return (
                  <Row
                    key={r.id}
                    title={r.display_name}
                    subtitle={groups.map((g) => GROUP_LABEL[g] ?? g).join(', ')}
                    leading={<SlotPicture muscleId={null} group={groups[0] ?? null} catalog={catalog} size={36} />}
                    trailing={open.day_type === r.day_type && <Icon name="check" size={18} width={2.5} className="text-accent-text" />}
                    chevron={false}
                    onPress={() => pickRecipe(panel.index, r)}
                  />
                );
              })}
            </RowGroup>
          </div>
        </SidePanel>
      )}
      {panel?.kind === 'muscles' && open && (
        <SidePanel title={`${open.day_name || WEEKDAY_NAME[open.weekday]}: muscles`} onClose={closePanel} actionLabel="Done">
          <Muscles all={all} value={musclesOf(open)} catalog={catalog} onChange={(ids) => setDay(panel.index, withMuscles(ids))} />
        </SidePanel>
      )}
    </div>
  );
}

function TextRow({ label, value, placeholder, onChange, strong }: { label: string; value: string; placeholder: string; onChange: (v: string) => void; strong?: boolean }) {
  return (
    <input
      aria-label={label}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`min-h-[52px] w-full bg-transparent px-4 text-[17px] outline-none placeholder:font-normal placeholder:text-slate-400 focus:bg-selected ${strong ? 'font-semibold' : ''}`}
    />
  );
}

/** A training day: what it works lit on a body, its workout, and how far along that is. */
function DayCard({ day, muscles, total, recipe, plans, catalog, onMove, onName, onDay, onMuscles, onRemove }: {
  day: SplitDay;
  muscles: string[];
  total: number;
  recipe?: ContentRecipe;
  plans: DayPlan[];
  catalog: Catalog;
  onMove: (weekday: number) => void;
  onName: (name: string) => void;
  onDay: () => void;
  onMuscles: () => void;
  onRemove: () => void;
}) {
  const lit = muscles.map((id) => catalog.musclesById.get(id)).filter((m) => m !== undefined);
  return (
    <section id={`day-${day.weekday}`} aria-label={WEEKDAY_NAME[day.weekday]} className="flex flex-col rounded-[20px] border border-slate-200 bg-white">
      <div className="flex items-center justify-between p-3 pb-0">
        <label className="relative flex items-center rounded-full bg-accent-tint text-[13px] font-semibold text-accent-text hover:bg-accent/40">
          <select aria-label="Weekday" value={day.weekday} onChange={(e) => onMove(Number(e.target.value))} className="cursor-pointer appearance-none rounded-full bg-transparent py-1.5 pl-3 pr-7 outline-none focus-visible:ring-2 focus-visible:ring-accent">
            {WEEKDAYS.map((w) => <option key={w} value={w}>{WEEKDAY_NAME[w]}</option>)}
          </select>
          <Icon name="next" size={11} width={3} className="pointer-events-none absolute right-2.5 rotate-90" />
        </label>
        <button type="button" aria-label={`Remove ${WEEKDAY_NAME[day.weekday]}`} onClick={onRemove} className="grid size-8 place-items-center rounded-full text-slate-400 hover:bg-red-50 hover:text-red-600">
          <Icon name="close" size={15} width={2.5} />
        </button>
      </div>

      <button type="button" aria-label="Change muscles" onClick={onMuscles} className="py-2 hover:opacity-80">
        <BodyPair muscles={lit} height={150} />
      </button>

      <input
        aria-label="Day name"
        value={day.day_name}
        placeholder="Name this day"
        onChange={(e) => onName(e.target.value)}
        className="mx-2 rounded-xl px-2 py-1 text-center text-[17px] font-semibold outline-none placeholder:font-normal placeholder:text-slate-400 hover:bg-slate-100 focus:bg-selected"
      />

      <div className="mt-2 flex flex-col">
        <Line label="Workout" onPress={onDay}>{recipe ? recipe.display_name : <span className="font-semibold text-amber-600">Choose</span>}</Line>
        <Line label="Muscles" onPress={onMuscles}>{muscles.length === 0 ? <span className="font-semibold text-amber-600">Choose</span> : muscles.length === total ? 'All' : muscles.length}</Line>
      </div>

      {recipe && (
        <Link to={`/recipes/${recipe.id}`} title="Open this day" className="mt-auto grid grid-cols-3 gap-1.5 border-t border-slate-200 p-3 hover:opacity-80">
          {LENGTHS.map((m) => {
            const plan = plans.find((p) => p.minutes === m);
            return (
              <span key={m} className={`flex flex-col items-center rounded-xl py-1.5 text-[13px] ${plan?.done ? 'bg-emerald-50 text-emerald-700' : plan ? 'bg-accent-tint text-accent-text' : 'bg-slate-100 text-slate-500'}`}>
                <span className="font-semibold tabular-nums">{m} min</span>
                {plan?.done ? 'Finished' : plan ? 'Draft' : 'Not yet'}
              </span>
            );
          })}
        </Link>
      )}
    </section>
  );
}

const Line = ({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) => (
  <button type="button" onClick={onPress} className="flex min-h-11 items-center gap-2 border-t border-slate-200 px-4 text-left text-[15px] hover:bg-slate-50">
    <span className="flex-1 text-slate-500">{label}</span>
    <span className="truncate">{children}</span>
    <Icon name="next" size={12} width={2.5} className="text-slate-400" />
  </button>
);

/** Every muscle by body part. Rear delts can be on pull day while the rest of
    the shoulders are on push, so it's per muscle, with a shortcut for the group. */
function Muscles({ all, value, catalog, onChange }: { all: PickMuscle[]; value: string[]; catalog: Catalog; onChange: (ids: string[]) => void }) {
  return (
    <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-4 pb-12">
      <p className="text-[15px] leading-5 text-slate-500">The muscles this day is for, as the app shows them.</p>
      {GROUPS.map((g) => {
        const ids = all.filter((m) => m.group === g).map((m) => m.id);
        const every = ids.every((id) => value.includes(id));
        const others = value.filter((id) => !ids.includes(id));
        return (
          <section key={g} className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[17px] font-semibold">{GROUP_LABEL[g]}</h2>
              <button type="button" onClick={() => onChange(every ? others : [...others, ...ids])} className="text-[13px] font-semibold text-accent-text hover:underline">
                {every ? 'Clear' : 'Select all'}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {all.filter((m) => m.group === g).map((m) => (
                <Tile
                  key={m.id}
                  picture={<SlotPicture muscleId={m.id} group={g} catalog={catalog} size={36} />}
                  name={m.name}
                  on={value.includes(m.id)}
                  onPress={() => onChange(value.includes(m.id) ? value.filter((x) => x !== m.id) : [...value, m.id])}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
