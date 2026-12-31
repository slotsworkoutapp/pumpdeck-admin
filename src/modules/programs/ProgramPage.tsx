import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Icon, Row, RowGroup, Section, SidePanel } from '../../components/appUi';
import { BodyCrop } from '../../components/BodyCrop';
import { exercisesIn, type Catalog, type LockedDay } from '../../lib/content';
import { COVERAGE_GROUPS, coverageStatus, GROUP_LABEL, groupTarget, perGroupSets } from '../../lib/coverage';
import { levelLabel, LEVELS, type Level } from '../../lib/freedom';
import { REGION_GROUPS, REGION_LABEL } from '../../lib/regions';
import { dayMinutes, fromLockedSlots, isStrength, isTooLong, slotInfo, type DaySlot } from '../../lib/slots';
import { EXTRA_MINUTES, makeRoom, plyoSlot, stretchesFor, trainsLegs, warmupsFor, type ExtraCircuit } from '../../lib/warmups';
import { formatRest } from '../exercises/editor/RestPicker';
import { CollectionPicture } from '../exercises/pictures';
import { Pill, Segmented, SlotEditor, SlotLine, SlotPicture } from './dayParts';
import SlotPicker, { type Pick } from './SlotPicker';
import { CopyDayPanel } from './CopyDayPanel';
import { byWeekday, WEEKDAY_NAME } from './week';
import { alignWeek, signature, usePrograms, weekOf, type Programs, type Scenario, type Week } from './programs';
import { ScenarioTabs } from './ScenarioGrid';

type Spot = { weekday: number; index: number };
/** Changes not saved yet, over the program they were made on. */
type Edits = Record<string, { base: string; days: LockedDay[] }>;

type Extras = { warmup: boolean; stretch: boolean; athletic: boolean };
const NO_EXTRAS: Extras = { warmup: false, stretch: false, athletic: false };

/** Warm-up and stretch; plyometrics are only on leg days, so they're counted per day. */
const extraCount = (x: Extras) => Number(x.warmup) + Number(x.stretch);

/** What someone may have asked for on top. Kept, so it holds while you go through programs. */
function useExtras() {
  const [extras, setExtras] = useState<Extras>(() => {
    try {
      return { ...NO_EXTRAS, ...(JSON.parse(localStorage.getItem('pd_preview_extras') ?? '{}') as Partial<Extras>) };
    } catch {
      return NO_EXTRAS;
    }
  });
  useEffect(() => localStorage.setItem('pd_preview_extras', JSON.stringify(extras)), [extras]);
  return [extras, setExtras] as const;
}

/** How specific the slots are. Kept, like the extras. */
function useLevel() {
  const [level, setLevel] = useState<Level>(() => LEVELS.find((l) => l.value === localStorage.getItem('pd_preview_level'))?.value ?? 'balanced');
  useEffect(() => localStorage.setItem('pd_preview_level', level), [level]);
  return [level, setLevel] as const;
}

/** One program: a split at one length for one goal. */
export default function ProgramPage() {
  const { key, minutes, goal } = useParams();
  const { error, data } = usePrograms();
  if (error) return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  if (!data) return <div className="p-8 text-slate-400">Loading…</div>;
  const split = data.splits.find((s) => s.key === key);
  const scenario = split && data.scenarios(split).find((s) => String(s.minutes) === minutes && s.goal.goal_key === goal);
  if (!scenario) return <div className="p-8 text-slate-500">This program doesn't exist any more.</div>;
  // Keyed by split: unsaved changes last while you look at its other lengths and goals.
  return <Editor key={scenario.split.key} scenario={scenario} data={data} />;
}

function Editor({ scenario, data }: { scenario: Scenario; data: Programs }) {
  const nav = useNavigate();
  const { catalog } = data;
  const { split, minutes, goal } = scenario;
  const scenarios = data.scenarios(split);

  // Kept in the browser, so leaving the page before saving loses nothing.
  const storeKey = `pd_program_${split.key}`;
  const [edits, setEdits] = useState<Edits>(() => {
    try {
      return JSON.parse(localStorage.getItem(storeKey) ?? '{}') as Edits;
    } catch {
      return {};
    }
  });
  useEffect(() => localStorage.setItem(storeKey, JSON.stringify(edits)), [storeKey, edits]);

  /** The edited version, unless what's saved has moved on since (or caught up). */
  const editOf = (s: Scenario) => {
    const edit = edits[s.id];
    if (!edit || data.reviewed[s.id]) return null;
    const now = signature(data.programOf(s));
    return edit.base === now && signature(edit.days) !== now ? edit.days : null;
  };
  const daysOf = (s: Scenario) => editOf(s) ?? data.programOf(s);
  const changed = scenarios.filter((s) => editOf(s));
  const days = [...daysOf(scenario)].sort(byWeekday);
  const status = data.statusOf(scenario);
  /** Frozen: nothing changes it until it's unlocked. */
  const isReviewed = status === 'reviewed';

  const [extras, setExtras] = useExtras();
  const [level, setLevel] = useLevel();
  /** The week at the level that's picked, which is what changes are made to. */
  const seen = data.daysAt(scenario, days, level);
  const plyo = extras.athletic ? plyoSlot(catalog) : null;
  const [open, setOpen] = useState<Spot | null>(null);
  const [picking, setPicking] = useState<{ weekday: number; index: number | null } | null>(null);
  const [drag, setDrag] = useState<Spot | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const [copying, setCopying] = useState<number | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closePicker = useCallback(() => setPicking(null), []);
  const closeGroup = useCallback(() => setGroup(null), []);
  const closeCopy = useCallback(() => setCopying(null), []);
  useEffect(() => {
    setOpen(null);
    setDrag(null);
    setCopied(null);
  }, [scenario.id, level]);

  /** Change some days, at the level that's picked. What's in a day is the same for every goal, so
      `everyGoal` makes the change there too; sets, reps and rest are each goal's own,
      but the muscle sets carry over to Strength while the two are the same.
      A reviewed program is frozen, so the change skips it. */
  function change(weekdays: number[], everyGoal: boolean, edit: (week: Week) => Week) {
    const like = weekOf(seen, weekdays);
    const next = { ...edits };
    for (const s of scenarios) {
      const here = s.id === scenario.id;
      if (data.reviewed[s.id] || (!here && !(everyGoal && s.minutes === minutes))) continue;
      const before = daysOf(s);
      const week = here ? like : alignWeek(like, weekOf(data.daysAt(s, before, level), weekdays), s.goal.goal_key);
      next[s.id] = { base: signature(data.programOf(s)), days: data.withSlots(s, before, edit(week), level) };
    }
    setEdits(next);
  }
  const changeDay = (weekday: number, everyGoal: boolean, edit: (slots: DaySlot[]) => DaySlot[]) =>
    change([weekday], everyGoal, (w) => ({ [weekday]: edit(w[weekday]) }));

  /** Drop a day's own version at this level, for both goals like any other change to what's in it. */
  function follow(weekday: number) {
    const next = { ...edits };
    for (const s of scenarios) {
      if (data.reviewed[s.id] || s.minutes !== minutes) continue;
      next[s.id] = { base: signature(data.programOf(s)), days: data.withSlots(s, daysOf(s), { [weekday]: null }, level) };
    }
    setEdits(next);
    setOpen(null);
  }

  function move(from: Spot, weekday: number, at: number) {
    change([from.weekday, weekday], true, (w) => {
      const next = { ...w, [from.weekday]: [...w[from.weekday]] };
      const [slot] = next[from.weekday].splice(from.index, 1);
      const index = from.weekday === weekday && at > from.index ? at - 1 : at;
      next[weekday] = [...next[weekday]];
      next[weekday].splice(index, 0, slot);
      return next;
    });
  }

  function pick(p: Pick) {
    if (!picking) return;
    const { weekday, index } = picking;
    if (index === null) {
      setOpen({ weekday, index: seen.find((d) => d.weekday === weekday)!.slots.length });
      changeDay(weekday, true, (slots) => [...slots, { ...p, reps: [10, 10, 10], rest: 90 }]);
    } else {
      changeDay(weekday, true, (slots) => slots.map((s, i) => (i === index ? { ...s, ...p } : s)));
    }
    setPicking(null);
  }

  /** Saves every change on the page; `review` also ticks or unticks this program. */
  async function save(review?: boolean) {
    setSaving(true);
    const list = scenarios.filter((s) => changed.includes(s) || (review !== undefined && s.id === scenario.id));
    setError(await data.save(list.map((s) => ({
      scenario: s,
      days: daysOf(s),
      reviewed: review !== undefined && s.id === scenario.id ? review : !!data.reviewed[s.id],
    }))));
    setSaving(false);
    data.reload();
  }

  const picked = picking && picking.index !== null ? fromLockedSlots(seen.find((d) => d.weekday === picking.weekday)!.slots)[picking.index] : null;

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-2 px-4 pb-1.5 pt-3">
        <button type="button" onClick={() => nav('/programs')} aria-label="Back" className="grid size-9 shrink-0 place-items-center rounded-full border border-slate-200 bg-white hover:bg-slate-100">
          <Icon name="back" size={17} />
        </button>
        <h1 className="min-w-0 truncate pl-1 text-[20px] font-bold tracking-tight">{split.display_name}</h1>
        <button
          type="button"
          disabled={changed.length > 0}
          title={changed.length ? 'Save or undo your changes first' : 'Its name, which days it trains, and whether it’s in the app'}
          onClick={() => nav(`/programs/${split.key}/settings`)}
          className="mr-auto shrink-0 rounded-full px-2.5 py-1 text-[13px] font-semibold text-accent-text hover:bg-slate-100 disabled:opacity-40"
        >
          Name, days and muscles
        </button>
        {changed.length > 0 && <button type="button" onClick={() => { setEdits({}); setOpen(null); }} className="h-9 shrink-0 rounded-full px-3 text-[15px] font-semibold text-red-600 hover:bg-red-50">Undo</button>}
        <button
          type="button"
          aria-pressed={isReviewed}
          disabled={saving}
          title={isReviewed ? 'Locked, so it can’t be changed by accident' : 'Locks it once the week looks right. It’s live in the app either way.'}
          onClick={() => save(!isReviewed)}
          className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold disabled:opacity-50 ${isReviewed ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-slate-900 text-white hover:bg-slate-700'}`}
        >
          {isReviewed && <Icon name="check" size={14} width={3} />}
          {isReviewed ? 'Reviewed · Unlock' : 'Mark reviewed'}
        </button>
        <button type="button" disabled={saving || changed.length === 0} onClick={() => save()} className="h-9 shrink-0 rounded-full bg-accent px-4 text-[15px] font-semibold text-ink hover:bg-accent-pressed disabled:bg-slate-100 disabled:text-slate-400">
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
      <div className="@container flex-1 overflow-y-auto px-4 pb-10">
        {/* Which program, its sets and what to add stay in view while the week scrolls. */}
        <div className="z-20 grid items-center gap-x-6 gap-y-3 border-b border-slate-200 bg-white pb-2.5 pt-1 @5xl:sticky @5xl:top-0 @5xl:grid-cols-[auto_minmax(0,1fr)_auto]">
          <ScenarioTabs scenarios={scenarios} statusOf={(s) => (editOf(s) ? 'unsaved' : data.statusOf(s))} activeId={scenario.id} />
          <WeeklySets days={seen.map((d) => ({ ...d, slots: makeRoom(d.slots, extraCount(extras) + (plyo && trainsLegs(d) ? 1 : 0), minutes) }))} catalog={catalog} onGroup={setGroup} />
          <div className="flex flex-col gap-1.5">
            <Segmented small label="How specific the slots are" options={LEVELS} value={level} onChange={setLevel} />
            <div className="flex gap-1.5">
              <Extra label="Warm-up" hint={`About ${EXTRA_MINUTES} minutes at the start`} on={extras.warmup} onChange={(warmup) => setExtras((x) => ({ ...x, warmup }))} />
              <Extra label="Stretch" hint={`About ${EXTRA_MINUTES} minutes at the end`} on={extras.stretch} onChange={(stretch) => setExtras((x) => ({ ...x, stretch }))} />
              <Extra label="Athleticism" hint="A plyometrics slot first on leg days, about 6 minutes" on={extras.athletic} onChange={(athletic) => setExtras((x) => ({ ...x, athletic }))} />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-2.5">
          {copied && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-[13px] text-emerald-700">{copied}</p>}
          {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-[13px] text-red-600">{error}</p>}

          {/* The whole week side by side, down to about 155px a day. */}
          <div className="grid items-start gap-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', maxWidth: seen.length * 340 }}>
            {seen.map((d) => (
              <DayColumn
                key={d.weekday}
                day={d}
                minutes={minutes}
                strength={isStrength(goal.goal_key)}
                extras={extras}
                plyo={trainsLegs(d) ? plyo : null}
                locked={isReviewed}
                level={level}
                own={data.isOwn(d, level)}
                onFollow={() => follow(d.weekday)}
                onCopy={() => setCopying(d.weekday)}
                otherDays={seen.filter((x) => x.weekday !== d.weekday)}
                catalog={catalog}
                open={open?.weekday === d.weekday ? open.index : null}
                drag={drag}
                onOpen={(index) => setOpen(index === null ? null : { weekday: d.weekday, index })}
                onSlots={(everyGoal, edit) => changeDay(d.weekday, everyGoal, edit)}
                onPick={(index) => setPicking({ weekday: d.weekday, index })}
                onMove={(index, weekday, at) => { move({ weekday: d.weekday, index }, weekday, at); setOpen(null); }}
                onDrag={(index) => setDrag(index === null ? null : { weekday: d.weekday, index })}
                onDrop={(at) => {
                  if (drag) move(drag, d.weekday, at);
                  setOpen(null);
                  setDrag(null);
                }}
              />
            ))}
          </div>

          <p className="text-xs leading-4 text-slate-500">
            {isReviewed
              ? 'Unlock the program to change its slots.'
              : 'Drag a slot to move it, even to another day. Slots change for both goals, unless the other is reviewed. ' + (isStrength(goal.goal_key) ? 'Sets, reps and rest change only for Strength.' : 'Sets carry over to Strength too, unless it has its own number; reps and rest don’t.')}
            {level !== 'balanced' && ` ${levelLabel(level)} is worked out from Muscles; a day you change here has its own version, and stops following Muscles.`}
            {' '}Warm-up, stretch and athleticism are only for looking: each takes one set off a later exercise if the day would run past its time.
          </p>
        </div>
      </div>

      {picking && (
        <SlotPicker
          title={picked ? 'Change muscle' : `Add to ${WEEKDAY_NAME[picking.weekday]}`}
          catalog={catalog}
          variations={level === 'structure'}
          current={picked && { familyKey: picked.familyKey, muscleId: picked.muscleId }}
          onPick={pick}
          onClose={closePicker}
        />
      )}
      {copying !== null && (
        <CopyDayPanel
          from={scenario}
          day={days.find((d) => d.weekday === copying)!}
          data={data}
          unsaved={changed.length > 0}
          onDone={(message) => { setCopying(null); setCopied(message); data.reload(); }}
          onClose={closeCopy}
        />
      )}
      {group && <GroupPanel group={group} days={seen} catalog={catalog} onClose={closeGroup} />}
    </div>
  );
}

/** Something people can ask for on top, switched on to see what it does to the week. */
function Extra({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      title={hint}
      onClick={() => onChange(!on)}
      className={`flex h-[30px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[13px] font-semibold ${on ? 'bg-accent text-ink hover:bg-accent-pressed' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
    >
      <Icon name={on ? 'check' : 'plus'} size={11} width={3} /> {label}
    </button>
  );
}

/** Sets a week per body part, against an even share of this program's total. */
function WeeklySets({ days, catalog, onGroup }: { days: LockedDay[]; catalog: Catalog; onGroup: (g: string) => void }) {
  const sets = perGroupSets(days);
  return (
    <section aria-label="Sets a week" className="grid grid-cols-2 gap-1.5 @md:grid-cols-4">
      {COVERAGE_GROUPS.map((g) => {
        const n = sets[g] ?? 0;
        const target = n ? groupTarget(sets, g) : 0;
        const status = n ? coverageStatus(n, target) : 'none';
        return (
          <button key={g} type="button" title={n ? `${n} sets a week. A balanced share would be ${target}.` : 'No sets'} onClick={() => onGroup(g)} className="flex h-[34px] items-center gap-1.5 rounded-[10px] bg-slate-100 px-1 text-left hover:bg-slate-200">
            <SlotPicture muscleId={null} group={g} catalog={catalog} size={26} />
            <span className="min-w-0 leading-[14px]">
              <span className="block truncate text-xs font-semibold leading-[14px]">{GROUP_LABEL[g]}</span>
              <span className={`block whitespace-nowrap text-xs tabular-nums leading-[14px] ${status === 'under' ? 'font-semibold text-red-600' : status === 'over' ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>
                {n ? `${n} of ${target}${status === 'under' ? ' · low' : status === 'over' ? ' · high' : ''}` : 'None'}
              </span>
            </span>
          </button>
        );
      })}
    </section>
  );
}

/** One body part's week: sets per muscle and per variation, zeros included. */
function GroupPanel({ group, days, catalog, onClose }: { group: string; days: LockedDay[]; catalog: Catalog; onClose: () => void }) {
  const slots = days.flatMap((d) => d.slots);
  const count = (match: (s: LockedDay['slots'][number]) => boolean) => slots.filter(match).reduce((n, s) => n + s.sets, 0);
  const whole = count((s) => s.familyKey === `group.${group}`);
  const families = catalog.families
    .filter((f) => f.enabled !== false && f.muscle_group_raw === group && !f.key.startsWith('group.'))
    .map((f) => ({
      ...f,
      sets: count((s) => s.familyKey === f.key),
      exercises: exercisesIn(catalog, f.key).map((e) => e.name).sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => b.sets - a.sets || a.sort_order - b.sort_order);
  const number = (n: number) => <span className={`text-[17px] tabular-nums ${n ? 'font-semibold' : 'text-slate-400'}`}>{n}</span>;
  return (
    <SidePanel title={`${GROUP_LABEL[group]} this week`} onClose={onClose}>
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-4 pb-12 [&>*]:shrink-0">
        <Section title="Sets by muscle">
          <RowGroup>
            {whole > 0 && <Row title={`Any ${GROUP_LABEL[group].toLowerCase()}`} leading={<SlotPicture muscleId={null} group={group} catalog={catalog} size={36} />} trailing={number(whole)} />}
            {catalog.muscles.filter((m) => m.group_raw === group && m.enabled !== false).map((m) => (
              <Row key={m.id} title={m.name} leading={<SlotPicture muscleId={m.id} group={group} catalog={catalog} size={36} />} trailing={number(count((s) => (s.muscleId ?? s.muscle) === m.id))} />
            ))}
          </RowGroup>
        </Section>
        {families.length > 0 && (
          <Section title="Sets by movement" note="Tap one to see its exercises.">
            <RowGroup>
              {families.map((f) => (
                <details key={f.key} className="group/f">
                  <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 px-4 hover:bg-slate-200/60 [&::-webkit-details-marker]:hidden">
                    <span className="flex-1 text-[17px]">{f.display_name}</span>
                    {number(f.sets)}
                    <Icon name="next" size={13} width={2.5} className="text-slate-400 transition-transform group-open/f:rotate-90" />
                  </summary>
                  <p className="px-4 pb-3 text-[15px] leading-5 text-slate-500">{f.exercises.join(', ') || 'No exercises yet.'}</p>
                </details>
              ))}
            </RowGroup>
          </Section>
        )}
      </div>
    </SidePanel>
  );
}

/** Something the app would add, tinted: it only shows. */
function AddedRow({ picture, name, detail, title }: { picture: ReactNode; name: string; detail: string; title?: string }) {
  return (
    <div title={title} className="flex min-h-[44px] items-center gap-2 border-t border-slate-200 bg-selected px-2.5 py-1">
      {picture}
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-semibold leading-[17px]">{name}</span>
        <span className="block truncate text-xs tabular-nums leading-4 text-slate-500">{detail}</span>
      </span>
    </div>
  );
}

function CircuitRow({ circuit, catalog }: { circuit: ExtraCircuit; catalog: Catalog }) {
  const regions = [...new Set(circuit.regions)];
  const groups = regions.flatMap((r) => REGION_GROUPS[r]);
  const picture = (
    <span className="block size-7 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
      <BodyCrop muscles={catalog.muscles.filter((m) => groups.includes(m.group_raw))} side="front" size={26} />
    </span>
  );
  return <AddedRow picture={picture} name={circuit.name} detail={circuit.detail.replace(' each', '')} title={`${regions.length > 1 ? 'Upper and lower body' : REGION_LABEL[regions[0]]} · ${circuit.detail}`} />;
}

function DayColumn({ day, minutes, strength, extras, plyo, locked, level, own, onFollow, onCopy, otherDays, catalog, open, drag, onOpen, onSlots, onPick, onMove, onDrag, onDrop }: {
  day: LockedDay;
  minutes: number;
  strength: boolean;
  extras: Extras;
  /** The plyometrics this day opens with, when training for athleticism. */
  plyo: DaySlot | null;
  /** The program is reviewed, so its slots only show. */
  locked: boolean;
  level: Level;
  /** Has its own version at this level. */
  own: boolean;
  onFollow: () => void;
  onCopy: () => void;
  otherDays: LockedDay[];
  catalog: Catalog;
  open: number | null;
  drag: Spot | null;
  onOpen: (index: number | null) => void;
  onSlots: (everyGoal: boolean, edit: (slots: DaySlot[]) => DaySlot[]) => void;
  onPick: (index: number | null) => void;
  onMove: (index: number, weekday: number, at: number) => void;
  onDrag: (index: number | null) => void;
  onDrop: (at: number) => void;
}) {
  const slots = fromLockedSlots(day.slots);
  /** As someone with those extras gets them. Changes are still made to the real ones. */
  const shown = fromLockedSlots(makeRoom(day.slots, extraCount(extras) + (plyo ? 1 : 0), minutes));
  const est = dayMinutes(shown);
  const over = isTooLong(est, minutes);
  /** What the extras add on top, so they never make the day itself read as too long. */
  const added = (plyo ? dayMinutes([plyo, ...shown]) - est : 0) + (slots.length ? extraCount(extras) * EXTRA_MINUTES : 0);
  const sets = shown.reduce((n, s) => n + s.reps.length, 0);
  const [dropAt, setOver] = useState<number | null>(null);
  const at = drag ? dropAt : null;

  return (
    <section aria-label={WEEKDAY_NAME[day.weekday]} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-col gap-1 px-2.5 pb-2 pt-2">
        <div className="flex items-baseline justify-between gap-2 text-xs font-semibold">
          <span className="text-slate-500">{WEEKDAY_NAME[day.weekday]}</span>
          {slots.length > 0 && <button type="button" onClick={onCopy} className="shrink-0 text-accent-text hover:underline">Copy to…</button>}
        </div>
        <h3 title={day.dayName} className="truncate text-[15px] font-bold leading-5">{day.dayName}</h3>
        <span className="h-1 overflow-hidden rounded-full bg-slate-100">
          <span className={`block h-full rounded-full ${over ? 'bg-amber-500' : 'bg-accent'}`} style={{ width: `${Math.min(100, ((est + added) / (minutes + added)) * 100)}%` }} />
        </span>
        <p className={`text-xs tabular-nums ${over ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>
          {est + added} min{over ? `, ${est - minutes} over` : ''} · {sets} sets
        </p>
        {own && (
          <p className="text-xs text-slate-500">
            Changed at {levelLabel(level)}.{!locked && <> <button type="button" onClick={onFollow} className="font-semibold text-accent-text hover:underline">Undo and follow again</button></>}
          </p>
        )}
      </div>

      {extras.warmup && slots.length > 0 && <CircuitRow circuit={warmupsFor(day)} catalog={catalog} />}
      {plyo && (
        <AddedRow
          picture={<CollectionPicture collection={catalog.musclesById.get(plyo.muscleId!)!} size={28} />}
          name={slotInfo(plyo, catalog).name}
          detail={`${plyo.reps.length} × ${plyo.reps[0]} · ${formatRest(plyo.rest)} rest`}
        />
      )}
      <ul
        onDragOver={(e) => {
          if (!drag) return;
          e.preventDefault();
          if (e.target === e.currentTarget) setOver(slots.length);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(null)}
        onDrop={(e) => {
          e.preventDefault();
          onDrop(at ?? slots.length);
          setOver(null);
        }}
        className="min-h-6"
      >
        {slots.map((s, i) => (
          <li
            key={i}
            draggable={!locked && open !== i}
            onDragStart={(e) => {
              e.dataTransfer.setData('text/plain', '');
              onDrag(i);
            }}
            onDragEnd={() => onDrag(null)}
            onDragOver={(e) => {
              if (!drag) return;
              const r = e.currentTarget.getBoundingClientRect();
              setOver(e.clientY < r.top + r.height / 2 ? i : i + 1);
            }}
            className={`relative ${open === i ? 'bg-slate-50' : ''}`}
          >
            <span className="absolute left-[46px] right-0 top-0 h-px bg-slate-200" />
            {(at === i || (at === slots.length && i === slots.length - 1)) && (
              <span className={`pointer-events-none absolute inset-x-3 z-10 h-[3px] rounded-full bg-accent ${at === i ? '-top-px' : '-bottom-px'}`} />
            )}
            <SlotLine
              slot={open === i ? s : shown[i]}
              catalog={catalog}
              open={open === i}
              note={open !== i && shown[i].reps.length < s.reps.length ? `−${s.reps.length - shown[i].reps.length} set` : null}
              onPress={locked ? undefined : () => onOpen(open === i ? null : i)}
            />
            {open === i && (
              <SlotEditor
                slot={s}
                onChange={(next) => {
                  const n = next.reps.length;
                  if (n === s.reps.length) return onSlots(false, (all) => all.map((x, j) => (j === i ? next : x)));
                  onSlots(!strength, (all) => all.map((x, j) => (j === i && x.reps.length === s.reps.length ? { ...x, reps: Array.from({ length: n }, (_, k) => x.reps[k] ?? x.reps[x.reps.length - 1]) } : x)));
                }}
              >
                <Pill onPress={() => onPick(i)}>Change muscle</Pill>
                <Pill disabled={i === 0} onPress={() => { onMove(i, day.weekday, i - 1); onOpen(i - 1); }}>Move up</Pill>
                <Pill disabled={i === slots.length - 1} onPress={() => { onMove(i, day.weekday, i + 2); onOpen(i + 1); }}>Move down</Pill>
                {otherDays.map((d) => (
                  <Pill key={d.weekday} onPress={() => onMove(i, d.weekday, d.slots.length)}>To {WEEKDAY_NAME[d.weekday].slice(0, 3)}</Pill>
                ))}
                <Pill danger onPress={() => { onSlots(true, (all) => all.filter((_, j) => j !== i)); onOpen(null); }}>Remove</Pill>
              </SlotEditor>
            )}
          </li>
        ))}
      </ul>

      {extras.stretch && slots.length > 0 && <CircuitRow circuit={stretchesFor(day)} catalog={catalog} />}
      <div className={locked ? 'hidden' : 'p-2'}>
        <button type="button" onClick={() => onPick(null)} className="flex h-8 w-full items-center justify-center gap-1.5 rounded-[10px] bg-accent-tint text-[13px] font-semibold text-accent-text hover:bg-accent/40">
          <Icon name="plus" size={11} width={3} /> Add slot
        </button>
      </div>
    </section>
  );
}
