import { useCallback, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Icon, Row, RowGroup, Section, SheetBar, SidePanel, SwitchRow, TextRow, Tile } from '../../components/appUi';
import { BodyPair } from '../../components/BodyCrop';
import { GROUPS, groupsForMuscles, musclesForGroups, orderedMuscles, type PickMuscle } from '../../components/MusclePicker';
import { saveSplit, type Catalog, type ContentSplit, type LockedDay, type SplitDay } from '../../lib/content';
import { GROUP_LABEL } from '../../lib/coverage';
import { supabase } from '../../lib/supabase';
import { SlotPicture } from './dayParts';
import { usePrograms, type DayAt, type Programs } from './programs';
import { byWeekday, WEEKDAY_NAME, WEEKDAYS, WeekStrip } from './week';

/** A program's name, the days it trains and what each is for. Its slots are on the program's own page. */
export default function ProgramSettings() {
  const { key } = useParams();
  const { error, data } = usePrograms();
  if (error) return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  if (!data) return <div className="p-8 text-slate-400">Loading…</div>;
  // The "new" route has no `:key`.
  const split = key ? data.splits.find((s) => s.key === key) : null;
  if (split === undefined) return <div className="p-8 text-slate-500">This program doesn't exist any more.</div>;
  return <Editor key={key ?? 'new'} split={split} data={data} />;
}

/** `from` = the day its slots come from: its own while it's left alone, another program's once one is picked, null for an empty day. */
type FormDay = SplitDay & { from: DayAt | null };
type Form = { display_name: string; blurb: string; enabled: boolean; days: FormDay[] };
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

/** Which days it's made of, whatever weekday they're on. */
const made = (days: FormDay[]) => JSON.stringify(days.map((d) => (d.from ? `${d.from.key}|${d.from.weekday}` : '')).sort());

function Editor({ split, data }: { split: ContentSplit | null; data: Programs }) {
  const nav = useNavigate();
  const { splits, catalog } = data;
  const all = orderedMuscles(catalog.muscles);
  const [start] = useState<Form>(() => ({
    display_name: split?.display_name ?? '',
    blurb: split?.blurb ?? '',
    // A new one stays out of the app until its week is filled in.
    enabled: split?.enabled ?? false,
    days: (split?.day_assignments ?? []).map((d) => ({ ...d, from: { key: split!.key, weekday: d.weekday } })),
  }));
  const [form, setForm] = useState(start);
  const [panel, setPanel] = useState<{ kind: 'slots' | 'muscles'; index: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closePanel = useCallback(() => setPanel(null), []);

  const put = (change: Partial<Form>) => setForm((f) => ({ ...f, ...change }));
  const setDay = (i: number, change: Partial<FormDay>) => setForm((f) => ({ ...f, days: f.days.map((d, j) => (j === i ? { ...d, ...change } : d)) }));
  /** A day saved before muscles were chosen one by one has only groups. */
  const musclesOf = (d: SplitDay) => d.muscles ?? musclesForGroups(all, d.groups);
  const withMuscles = (ids: string[]) => ({ muscles: ids, groups: groupsForMuscles(all, ids) });
  /** The saved day a day's slots come from. */
  const sourceOf = (from: DayAt | null) => {
    const at = from && splits.find((s) => s.key === from.key);
    const day = at?.day_assignments.find((d) => d.weekday === from!.weekday);
    return at && day ? { split: at, day } : null;
  };
  /** One of its own days, and not a second copy of it. */
  const isOwnDay = (d: FormDay) => !!split && d.from?.key === split.key && form.days.filter((x) => x.from?.key === split.key && x.from.weekday === d.from!.weekday).length === 1;
  const slotsSaid = (d: FormDay) => {
    const source = sourceOf(d.from);
    return !source ? 'Empty' : isOwnDay(d) ? 'Its own' : `${source.day.day_name}, ${source.split.display_name}`;
  };

  const changed = JSON.stringify(form) !== JSON.stringify(start);
  const remade = made(form.days) !== made(start.days);
  const reviewed = split ? data.scenarios(split).filter((s) => data.reviewed[s.id]).length : 0;
  const empty = form.days.filter((d) => !d.from).length;
  const missing = !form.display_name.trim() ? 'Give it a name.' : !form.days.length ? 'Pick at least one day.' : null;

  function pressWeekday(weekday: number) {
    const at = form.days.findIndex((d) => d.weekday === weekday);
    if (at >= 0) return document.getElementById(`day-${weekday}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    put({ days: [...form.days, { weekday, day_name: '', day_type: null, groups: [], muscles: [], from: null }] });
    setPanel({ kind: 'slots', index: form.days.length });
  }

  /** Onto a day that's taken, the two trade places. */
  function moveDay(i: number, weekday: number) {
    const from = form.days[i].weekday;
    put({ days: form.days.map((d, j) => (j === i ? { ...d, weekday } : d.weekday === weekday ? { ...d, weekday: from } : d)) });
  }

  /** Start a day from another one. Its name and muscles follow, unless you've set your own. */
  function pickSource(i: number, from: DayAt | null) {
    const d = form.days[i];
    const was = sourceOf(d.from)?.day;
    const next = sourceOf(from)?.day;
    const ownName = d.day_name.trim() && d.day_name !== was?.day_name;
    const ownMuscles = musclesOf(d).length > 0 && (!was || JSON.stringify(musclesOf(d)) !== JSON.stringify(musclesOf(was)));
    setDay(i, {
      from,
      day_type: next?.day_type ?? null,
      ...(!next || ownName ? {} : { day_name: next.day_name }),
      ...(!next || ownMuscles ? {} : withMuscles(musclesOf(next))),
    });
    setPanel(null);
  }

  async function save() {
    setSaving(true);
    setError(null);
    const days = [...form.days].sort((a, b) => a.weekday - b.weekday);
    const row = {
      key: split?.key ?? newKey(form.display_name, splits.map((s) => s.key)),
      display_name: form.display_name.trim(),
      blurb: form.blurb.trim() || null,
      // The app offers a split for exactly the days it trains.
      min_days: form.days.length,
      max_days: form.days.length,
      enabled: form.enabled,
      day_assignments: days.map(({ from: _, ...d }) => d),
      sort_order: split?.sort_order ?? Math.max(0, ...splits.map((s) => s.sort_order)) + 1,
    };
    const target = { ...(split ?? { id: '' }), ...row } as ContentSplit;
    // Every length and goal gets the same days, each with its own slots.
    const programs = data.scenarios(target).map((scenario) => data.rowOf({
      scenario,
      reviewed: !!data.reviewed[scenario.id] && !remade,
      days: days.map((d): LockedDay => {
        const source = sourceOf(d.from);
        const saved = source && data.programOf(data.scenarioOf(source.split, scenario.minutes, scenario.goal)).find((x) => x.weekday === d.from!.weekday);
        return { ...(saved ?? { slots: [] }), weekday: d.weekday, dayName: d.day_name, dayType: d.day_type };
      }),
    }));
    const { error } = await saveSplit(row, programs);
    setSaving(false);
    if (error) setError(error.message);
    else nav(`/programs/${row.key}/60/${data.goals[0].goal_key}`, { replace: true });
  }

  async function del() {
    if (!split || !confirm(`Delete "${split.display_name}" and its days at every length? This can't be undone.`)) return;
    setSaving(true);
    const { error } = await supabase.from('content_split_templates').delete().eq('key', split.key);
    setSaving(false);
    if (error) setError(error.message);
    else nav('/programs');
  }

  const back = () => nav(split ? `/programs/${split.key}/60/${data.goals[0].goal_key}` : '/programs');
  const open = panel && form.days[panel.index];
  return (
    <div className="flex h-full flex-col">
      <SheetBar
        title={split ? form.display_name || 'Program' : 'New program'}
        closeIcon="back"
        onClose={() => (!changed || confirm('Leave without saving your changes?')) && back()}
        actionLabel={saving ? 'Saving…' : 'Save'}
        actionDisabled={saving || !changed || !!missing}
        onAction={save}
      />
      <div className="@container flex-1 overflow-y-auto px-6 pb-16 pt-2">
        <div className="mx-auto flex max-w-5xl flex-col gap-7">
          {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-[15px] text-red-600">{error}</p>}
          {remade && reviewed > 0 && (
            <p className="rounded-2xl bg-amber-50 px-4 py-3 text-[15px] text-amber-800">Its week is changing, so saving puts all its lengths back to not reviewed.</p>
          )}
          {form.enabled && empty > 0 && (
            <p className="rounded-2xl bg-amber-50 px-4 py-3 text-[15px] text-amber-800">{empty === 1 ? 'One day is' : `${empty} days are`} empty, and this program is in the app. Fill it in before people pick it, or turn it off below.</p>
          )}

          <Section title="Name" note={changed ? missing : null}>
            <RowGroup>
              <TextRow label="Name" value={form.display_name} placeholder="4-day Upper / Lower" onChange={(v) => put({ display_name: v })} strong />
              <TextRow label="Description" value={form.blurb} placeholder="A few words on who it suits" onChange={(v) => put({ blurb: v })} />
            </RowGroup>
          </Section>

          <Section title={`Week · ${form.days.length} ${form.days.length === 1 ? 'day' : 'days'}`} note="Tap a white day to train on it. People can move the days around when they choose this program.">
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
                  slots={slotsSaid(day)}
                  empty={!day.from}
                  catalog={catalog}
                  onMove={(w) => moveDay(index, w)}
                  onName={(day_name) => setDay(index, { day_name })}
                  onSlots={() => setPanel({ kind: 'slots', index })}
                  onMuscles={() => setPanel({ kind: 'muscles', index })}
                  onRemove={() => put({ days: form.days.filter((_, j) => j !== index) })}
                />
              ))}
          </div>

          <RowGroup>
            <SwitchRow title="In the app" subtitle="Off hides it when people build a program" value={form.enabled} onChange={(v) => put({ enabled: v })} />
            {split && <Row title="Delete program" destructive chevron={false} onPress={del} />}
          </RowGroup>
        </div>
      </div>

      {panel?.kind === 'slots' && open && (
        <SidePanel title={`${WEEKDAY_NAME[open.weekday]}: start from…`} onClose={closePanel}>
          <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-4 pb-12 [&>*]:shrink-0">
            <p className="text-[15px] leading-5 text-slate-500">Copies a day’s slots at every length. After that this day is its own, so changing it never changes the one it came from.</p>
            <RowGroup>
              <Row title="Empty day" subtitle="Add its slots yourself" trailing={!open.from && <Tick />} chevron={false} onPress={() => pickSource(panel.index, null)} />
            </RowGroup>
            {splits.map((s) => (
              <Section key={s.key} title={s.display_name}>
                <RowGroup>
                  {[...s.day_assignments].sort(byWeekday).map((d) => {
                    const groups = groupsForMuscles(all, musclesOf(d));
                    return (
                      <Row
                        key={d.weekday}
                        title={d.day_name || WEEKDAY_NAME[d.weekday]}
                        subtitle={groups.length === GROUPS.length ? 'Whole body' : groups.map((g) => GROUP_LABEL[g]).join(', ')}
                        leading={<SlotPicture muscleId={null} group={groups[0] ?? null} catalog={catalog} size={36} />}
                        trailing={open.from?.key === s.key && open.from.weekday === d.weekday && <Tick />}
                        chevron={false}
                        onPress={() => pickSource(panel.index, { key: s.key, weekday: d.weekday })}
                      />
                    );
                  })}
                </RowGroup>
              </Section>
            ))}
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

const Tick = () => <Icon name="check" size={18} width={2.5} className="text-accent-text" />;

/** A training day: what it works lit on a body, its name, and where its slots come from. */
function DayCard({ day, muscles, total, slots, empty, catalog, onMove, onName, onSlots, onMuscles, onRemove }: {
  day: SplitDay;
  muscles: string[];
  total: number;
  slots: string;
  empty: boolean;
  catalog: Catalog;
  onMove: (weekday: number) => void;
  onName: (name: string) => void;
  onSlots: () => void;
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
        <Line label="Slots" onPress={onSlots}>{empty ? <span className="font-semibold text-amber-600">{slots}</span> : slots}</Line>
        <Line label="Muscles" onPress={onMuscles}>{muscles.length === 0 ? <span className="font-semibold text-amber-600">Choose</span> : muscles.length === total ? 'All' : muscles.length}</Line>
      </div>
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
