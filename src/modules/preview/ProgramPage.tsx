import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Icon, Row, RowGroup, Section, SheetBar, SidePanel, SwitchRow } from '../../components/appUi';
import { BodyCrop } from '../../components/BodyCrop';
import { unlockProgram, type Catalog, type ContentSplit, type LockedDay } from '../../lib/content';
import { COVERAGE_GROUPS, coverageStatus, GROUP_LABEL, groupTarget, perGroupSets } from '../../lib/coverage';
import { dayMinutes, fromLockedSlots, isStrength, isTooLong, slotInfo, type DaySlot } from '../../lib/dayPlans';
import { levelLabel, LEVELS, OTHER_LEVELS, type Level } from '../../lib/freedom';
import type { GenDay } from '../../lib/generate';
import { REGION_GROUPS, REGION_LABEL } from '../../lib/regions';
import { EXTRA_MINUTES, makeRoom, plyoSlot, stretchesFor, trainsLegs, warmupsFor, type ExtraCircuit } from '../../lib/warmups';
import { formatRest } from '../exercises/editor/RestPicker';
import { CollectionPicture } from '../exercises/pictures';
import { Pill, Segmented, SlotEditor, SlotLine, SlotPicture } from '../recipes/dayParts';
import SlotPicker, { type Pick } from '../recipes/SlotPicker';
import { byWeekday, WEEKDAY_NAME } from '../splits/week';
import { alignWeek, sameSlots, signature, usePrograms, weekOf, type Programs, type Scenario, type Week } from './programs';
import { ScenarioGrid } from './ScenarioGrid';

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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closePicker = useCallback(() => setPicking(null), []);
  const closeGroup = useCallback(() => setGroup(null), []);
  useEffect(() => {
    setOpen(null);
    setDrag(null);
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
      const saved = data.programOf(s);
      // A day changed back to how it was follows the shared day again, if it did.
      const edited = data.withSlots(s, before, edit(week), level).map((d) => {
        const was = saved.find((x) => x.weekday === d.weekday);
        return was && sameSlots(d, was) ? { ...d, fromDay: was.fromDay } : d;
      });
      next[s.id] = { base: signature(saved), days: edited };
    }
    setEdits(next);
  }
  const changeDay = (weekday: number, everyGoal: boolean, edit: (slots: DaySlot[]) => DaySlot[]) =>
    change([weekday], everyGoal, (w) => ({ [weekday]: edit(w[weekday]) }));

  /** Drop this program's own version of a day at this level, for both goals like any other change to what's in it. */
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
      changeDay(weekday, true, (slots) => [...slots, { ...p, reps: [10, 10, 10], rest: 90, strength: null }]);
    } else {
      changeDay(weekday, true, (slots) => slots.map((s, i) => (i === index ? { ...s, ...p } : s)));
    }
    setPicking(null);
  }

  /** Saves every change on the page; `review` also ticks or unticks this program. */
  async function save(review?: boolean) {
    setSaving(true);
    // Unlocking one with no days of its own lets it follow the shared days again.
    if (review === false && days.every((d) => d.fromDay && !OTHER_LEVELS.some((l) => data.isOwn(d, l)))) {
      const { error } = await unlockProgram(split.key, minutes, goal.goal_key);
      setError(error ? `Couldn't unlock: ${error.message}` : null);
      setSaving(false);
      return data.reload();
    }
    const list = scenarios.filter((s) => changed.includes(s) || (review !== undefined && s.id === scenario.id));
    setError(await data.save(list.map((s) => ({
      scenario: s,
      days: daysOf(s),
      reviewed: review !== undefined && s.id === scenario.id ? review : !!data.reviewed[s.id],
    }))));
    setSaving(false);
    data.reload();
  }

  async function reset() {
    if (!confirm(`Drop your saved version of this program and build it again?${isReviewed ? ' It will stop being reviewed.' : ''}`)) return;
    setSaving(true);
    const { error } = await unlockProgram(split.key, minutes, goal.goal_key);
    setSaving(false);
    setError(error ? `Couldn't reset: ${error.message}` : null);
    if (!error) setEdits(({ [scenario.id]: _, ...rest }) => rest);
    data.reload();
  }

  const picked = picking && picking.index !== null ? fromLockedSlots(seen.find((d) => d.weekday === picking.weekday)!.slots)[picking.index] : null;

  return (
    <div className="flex h-full flex-col">
      <SheetBar
        title={split.display_name}
        closeIcon="back"
        onClose={() => nav('/preview')}
        actionLabel={saving ? 'Saving…' : 'Save'}
        actionDisabled={saving || changed.length === 0}
        onAction={() => save()}
      />
      <div className="@container flex-1 overflow-y-auto px-6 pb-16 pt-2">
        <div className="mx-auto flex max-w-6xl flex-col gap-7">
          {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-[15px] text-red-600">{error}</p>}

          <div className="mx-auto flex w-full max-w-xl flex-col gap-3">
            <ScenarioGrid scenarios={scenarios} statusOf={(s) => (editOf(s) ? 'unsaved' : data.statusOf(s))} activeId={scenario.id} />
            <button
              type="button"
              aria-pressed={isReviewed}
              disabled={saving}
              onClick={() => save(!isReviewed)}
              className={`flex h-12 items-center justify-center gap-2 rounded-2xl text-[17px] font-semibold disabled:opacity-50 ${isReviewed ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-slate-900 text-white hover:bg-slate-700'}`}
            >
              {isReviewed && <Icon name="check" size={16} width={3} />}
              {isReviewed ? 'Reviewed · Unlock to change' : 'Mark reviewed'}
            </button>
            <p className="text-center text-[13px] leading-[18px] text-slate-500">
              {isReviewed ? 'Locked. It stays like this in the app, even if its days change.' : 'Live in the app now. Mark it reviewed and it stays like this, even if its days change.'}
            </p>
          </div>

          <Section
            title="How specific should the slots be?"
            note={`${LEVELS.find((l) => l.value === level)!.example}${level === 'balanced' ? '' : ' It’s worked out from Muscles. A day you change here is this program’s own at this level, and stops following Muscles.'}`}
          >
            <Segmented label="How specific the slots are" options={LEVELS} value={level} onChange={setLevel} />
          </Section>

          <Section title="If someone asks for them" note="Each takes one set off a later exercise if the day would run past its time, and no exercise is cut. Only for looking: the program is saved without them.">
            <div className="grid gap-2 @2xl:grid-cols-2">
              <RowGroup><SwitchRow title="Warm-up" subtitle={`Adds about ${EXTRA_MINUTES} minutes at the start`} value={extras.warmup} onChange={(warmup) => setExtras((x) => ({ ...x, warmup }))} /></RowGroup>
              <RowGroup><SwitchRow title="Stretch" subtitle={`Adds about ${EXTRA_MINUTES} minutes at the end`} value={extras.stretch} onChange={(stretch) => setExtras((x) => ({ ...x, stretch }))} /></RowGroup>
              <RowGroup><SwitchRow title="Train for athleticism" subtitle="A plyometrics slot first on leg days, about 6 minutes" value={extras.athletic} onChange={(athletic) => setExtras((x) => ({ ...x, athletic }))} /></RowGroup>
            </div>
          </Section>

          <WeeklySets days={seen.map((d) => ({ ...d, slots: makeRoom(d.slots, extraCount(extras) + (plyo && trainsLegs(d) ? 1 : 0), minutes) }))} catalog={catalog} onGroup={setGroup} />

          <Section title="Week" note={isReviewed ? 'Unlock the program at the top to change its slots.' : 'Changes here are only for this program; the shared day stays as it is. Drag a slot to move it, even to another day. Slots change for both goals, unless the other is reviewed. ' + (isStrength(goal.goal_key) ? 'Sets, reps and rest change only for Strength.' : 'Sets carry over to Strength too, unless it has its own number; reps and rest don’t.')}>
            <div className="grid items-start gap-3 @2xl:grid-cols-2 @4xl:grid-cols-3">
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
                  finished={data.isFinished(d.dayType, minutes)}
                  saved={data.hasSaved(scenario.id)}
                  recipeId={data.recipes.find((r) => r.day_type === d.dayType)?.id}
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
          </Section>

          <RowGroup>
            <Row title="Days, names and muscles" subtitle="Change the week itself on the split's page" onPress={() => nav(`/splits/${split.key}`)} />
            {changed.length > 0 && <Row title="Undo unsaved changes" destructive chevron={false} onPress={() => { setEdits({}); setOpen(null); }} />}
            {data.hasSaved(scenario.id) && (
              <Row title="Reset this program" subtitle="Drops your saved version and builds it again from your days" destructive chevron={false} onPress={reset} />
            )}
          </RowGroup>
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
      {group && <GroupPanel group={group} days={seen} catalog={catalog} onClose={closeGroup} />}
    </div>
  );
}

/** Sets a week per body part, against an even share of this program's total. */
function WeeklySets({ days, catalog, onGroup }: { days: LockedDay[]; catalog: Catalog; onGroup: (g: string) => void }) {
  const sets = perGroupSets(days as unknown as GenDay[]);
  const total = COVERAGE_GROUPS.reduce((n, g) => n + (sets[g] ?? 0), 0);
  return (
    <Section title={`Sets a week · ${total}`} note="The second number is a balanced share of this program's sets. Tap one to see its muscles.">
      <div className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
        {COVERAGE_GROUPS.map((g) => {
          const n = sets[g] ?? 0;
          const target = n ? groupTarget(sets, g) : 0;
          const status = n ? coverageStatus(n, target) : 'none';
          return (
            <button key={g} type="button" onClick={() => onGroup(g)} className="flex items-center gap-2.5 rounded-[14px] bg-slate-100 p-2 text-left hover:bg-slate-200">
              <SlotPicture muscleId={null} group={g} catalog={catalog} size={40} />
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold leading-5">{GROUP_LABEL[g]}</span>
                <span className={`block text-[13px] tabular-nums leading-[18px] ${status === 'under' ? 'font-semibold text-red-600' : status === 'over' ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>
                  {n ? `${n} of ${target}${status === 'under' ? ' · low' : status === 'over' ? ' · high' : ''}` : 'None'}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </Section>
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
      exercises: catalog.exercises.filter((e) => e.movement_family_key === f.key).map((e) => e.name).sort((a, b) => a.localeCompare(b)),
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
          <Section title="Sets by variation" note="Tap one to see its exercises.">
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

/** A warm-up or stretch circuit the app would add. It only shows. */
function CircuitRow({ circuit, catalog }: { circuit: ExtraCircuit; catalog: Catalog }) {
  const regions = [...new Set(circuit.regions)];
  const groups = regions.flatMap((r) => REGION_GROUPS[r]);
  return (
    <div className="relative flex min-h-[60px] items-center gap-3 bg-selected px-4 py-2">
      <span className="absolute left-[68px] right-0 top-0 h-px bg-slate-200" />
      <span className="block size-10 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
        <BodyCrop muscles={catalog.muscles.filter((m) => groups.includes(m.group_raw))} side="front" size={38} />
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold leading-5">{circuit.name}</span>
        <span className="block text-[13px] tabular-nums leading-[18px] text-slate-500">{regions.length > 1 ? 'Upper and lower body' : REGION_LABEL[regions[0]]} · {circuit.detail}</span>
      </span>
    </div>
  );
}

function DayColumn({ day, minutes, strength, extras, plyo, locked, level, own, onFollow, finished, saved, recipeId, otherDays, catalog, open, drag, onOpen, onSlots, onPick, onMove, onDrag, onDrop }: {
  day: LockedDay;
  minutes: number;
  strength: boolean;
  extras: Extras;
  /** The plyometrics this day opens with, when training for athleticism. */
  plyo: DaySlot | null;
  /** The program is reviewed, so its slots only show. */
  locked: boolean;
  level: Level;
  /** Changed for this program at this level. */
  own: boolean;
  onFollow: () => void;
  /** The shared day it follows is marked finished, not still a draft. */
  finished: boolean;
  /** The program has a saved copy, so a day that doesn't follow a shared one is this split's own. */
  saved: boolean;
  recipeId?: string;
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
  const est = dayMinutes(shown, '');
  const over = isTooLong(est, minutes);
  /** What the extras add on top, so they never make the day itself read as too long. */
  const added = (plyo ? dayMinutes([plyo, ...shown], '') - est : 0) + (slots.length ? extraCount(extras) * EXTRA_MINUTES : 0);
  const sets = shown.reduce((n, s) => n + s.reps.length, 0);
  const source = own ? 'Only in this split' : locked && day.fromDay ? 'Open day' : day.fromDay ? (finished ? 'Finished day' : 'Draft day') : saved || day.fromDay === false ? 'Only in this split' : 'From the old recipe';
  const [dropAt, setOver] = useState<number | null>(null);
  const at = drag ? dropAt : null;

  return (
    <section aria-label={WEEKDAY_NAME[day.weekday]} className="overflow-hidden rounded-[20px] border border-slate-200 bg-white">
      <div className="flex flex-col gap-2 p-4 pb-3">
        <div className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span className="block text-[13px] font-semibold text-slate-500">{WEEKDAY_NAME[day.weekday]}</span>
            <h3 className="truncate text-xl font-bold leading-6">{day.dayName}</h3>
          </span>
          {recipeId ? (
            <Link to={`/recipes/${recipeId}`} title="Open this day" className={`flex shrink-0 items-center gap-1 text-[13px] font-semibold hover:underline ${!locked && day.fromDay && finished ? 'text-emerald-600' : 'text-slate-500'}`}>
              {source} <Icon name="next" size={10} width={3} />
            </Link>
          ) : (
            <span className="shrink-0 text-[13px] font-semibold text-amber-600">No workout chosen</span>
          )}
        </div>
        <span className="h-1.5 overflow-hidden rounded-full bg-slate-100">
          <span className={`block h-full rounded-full ${over ? 'bg-amber-500' : 'bg-accent'}`} style={{ width: `${Math.min(100, ((est + added) / (minutes + added)) * 100)}%` }} />
        </span>
        <p className={`text-[13px] tabular-nums ${over ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>
          About {est + added} min{over ? `, ${est - minutes} over` : ''} · {sets} sets
        </p>
        {own && (
          <p className="text-[13px] text-slate-500">
            Changed at {levelLabel(level)}.{!locked && <> <button type="button" onClick={onFollow} className="font-semibold text-accent-text hover:underline">Undo and follow again</button></>}
          </p>
        )}
      </div>

      {extras.warmup && slots.length > 0 && <CircuitRow circuit={warmupsFor(day)} catalog={catalog} />}
      {plyo && (
        <div className="relative flex min-h-[60px] items-center gap-3 bg-selected px-4 py-2">
          <span className="absolute left-[68px] right-0 top-0 h-px bg-slate-200" />
          <CollectionPicture collection={catalog.musclesById.get(plyo.muscleId!)!} size={40} />
          <span className="min-w-0">
            <span className="block text-[15px] font-semibold leading-5">{slotInfo(plyo, catalog).name}</span>
            <span className="block text-[13px] tabular-nums leading-[18px] text-slate-500">{plyo.reps.length} × {plyo.reps[0]} · {formatRest(plyo.rest)} rest</span>
          </span>
        </div>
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
            <span className="absolute left-[68px] right-0 top-0 h-px bg-slate-200" />
            {(at === i || (at === slots.length && i === slots.length - 1)) && (
              <span className={`pointer-events-none absolute inset-x-3 z-10 h-[3px] rounded-full bg-accent ${at === i ? '-top-px' : '-bottom-px'}`} />
            )}
            {/* These numbers are already this goal's own, so no goal is passed on. */}
            <SlotLine
              slot={open === i ? s : shown[i]}
              index={i}
              goalKey=""
              catalog={catalog}
              open={open === i}
              note={open !== i && shown[i].reps.length < s.reps.length ? `was ${s.reps.length} sets` : null}
              onPress={locked ? undefined : () => onOpen(open === i ? null : i)}
            />
            {open === i && (
              <SlotEditor
                slot={s}
                index={i}
                goalKey=""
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
      <div className={locked ? 'hidden' : 'p-4 pt-2'}>
        <button type="button" onClick={() => onPick(null)} className="flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-accent-tint text-[15px] font-semibold text-accent-text hover:bg-accent/40">
          <Icon name="plus" size={14} width={3} /> Add slot
        </button>
      </div>
    </section>
  );
}
