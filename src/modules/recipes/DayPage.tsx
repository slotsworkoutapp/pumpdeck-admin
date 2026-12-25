import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Icon, Row, RowGroup, SheetBar } from '../../components/appUi';
import { supabase } from '../../lib/supabase';
import { useCatalog, useGoals, useRecipes, useSplits, type Catalog, type ContentGoal, type ContentRecipe, type LockedProgram, type LockedSlot } from '../../lib/content';
import {
  dayMinutes, fromLockedSlots, isStrength, isTooLong, LENGTHS, programsUsing, saveDayPlans, useDayPlans,
  type DayPlan, type DaySlot, type Length,
} from '../../lib/dayPlans';
import { generateProgram } from '../../lib/generate';
import { Pill, Segmented, SlotEditor, SlotLine } from './dayParts';
import SlotPicker, { type Pick } from './SlotPicker';

type Days = Record<Length, DayPlan>;
type Spot = { minutes: Length; index: number };

/** One kind of day at 30, 45 and 60 minutes, side by side. */
export default function DayPage() {
  const { id } = useParams();
  const { recipes, error: e1 } = useRecipes();
  const { catalog, error: e2 } = useCatalog();
  const { goals, error: e3 } = useGoals();
  const { splits, error: e4 } = useSplits();
  const { plans, error: e5, reload } = useDayPlans();
  const [programs, setPrograms] = useState<LockedProgram[] | null>(null);
  const [e6, setE6] = useState<string | null>(null);
  useEffect(() => {
    supabase.from('content_locked_programs').select('*').then(({ data, error }) => {
      if (error) setE6(error.message);
      else setPrograms(data as LockedProgram[]);
    });
  }, []);

  const error = e1 ?? e2 ?? e3 ?? e4 ?? e5 ?? e6;
  if (error) return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  if (!recipes || !catalog || !goals || !splits || !plans || !programs) return <div className="p-8 text-slate-400">Loading…</div>;
  const recipe = recipes.find((r) => r.id === id);
  if (!recipe) return <div className="p-8 text-slate-500">This day doesn't exist any more.</div>;
  const inSplits = splits.filter((s) => s.enabled && s.day_assignments.some((d) => d.day_type === recipe.day_type)).map((s) => s.display_name);
  return <Editor key={recipe.id} recipe={recipe} catalog={catalog} goals={goals} plans={plans} programs={programs} inSplits={inSplits} onSaved={reload} />;
}

/** What the old recipe makes at this length, as a place to start. */
function fromRecipe(recipe: ContentRecipe, minutes: Length, goal: ContentGoal, catalog: Catalog): DaySlot[] {
  const split = {
    key: '', display_name: '', blurb: null, min_days: 1, max_days: 1, sort_order: 0, enabled: true,
    day_assignments: [{ weekday: 2, day_name: '', day_type: recipe.day_type, groups: [] }],
  };
  const [day] = generateProgram(split, [recipe], goal, minutes, catalog);
  return fromLockedSlots(day.slots.map((s): LockedSlot => ({ ...s, muscleId: s.kind === 'muscle' ? s.muscle : null })));
}

const byLength = <T,>(f: (m: Length) => T) => Object.fromEntries(LENGTHS.map((m) => [m, f(m)])) as Record<Length, T>;
const same = (a: DayPlan, b: DayPlan) => JSON.stringify(a.slots) === JSON.stringify(b.slots) && a.done === b.done;
const pickOf = (s: DaySlot): Pick => ({ familyKey: s.familyKey, muscleId: s.muscleId });

function Editor({ recipe, catalog, goals, plans, programs, inSplits, onSaved }: { recipe: ContentRecipe; catalog: Catalog; goals: ContentGoal[]; plans: DayPlan[]; programs: LockedProgram[]; inSplits: string[]; onSaved: () => Promise<void> }) {
  const nav = useNavigate();
  const dayType = recipe.day_type;
  const muscleGoal = goals.find((g) => !isStrength(g.goal_key)) ?? goals[0];

  /** The days as saved; before that, what the recipe makes. */
  const saved = useMemo<Days>(
    () => byLength((minutes) => {
      const plan = plans.find((p) => p.day_type === dayType && p.minutes === minutes);
      return plan ?? { day_type: dayType, minutes, slots: fromRecipe(recipe, minutes, muscleGoal, catalog), done: false };
    }),
    [plans, recipe, dayType, muscleGoal, catalog],
  );
  // Changes only, over what's saved. Kept in the browser, so leaving the page
  // before saving loses nothing.
  const storeKey = `pd_day_${dayType}`;
  const [edits, setEdits] = useState<Partial<Days>>(() => {
    try {
      const kept = JSON.parse(localStorage.getItem(storeKey) ?? 'null') as { base: string; edits: Partial<Days> } | null;
      return kept?.base === JSON.stringify(saved) ? kept.edits : {};
    } catch {
      return {};
    }
  });
  const days = byLength((m) => edits[m] ?? saved[m]);
  const changed = LENGTHS.filter((m) => edits[m] && !same(edits[m], saved[m]));
  useEffect(() => {
    if (changed.length) localStorage.setItem(storeKey, JSON.stringify({ base: JSON.stringify(saved), edits }));
    else localStorage.removeItem(storeKey);
  }, [storeKey, saved, edits, changed.length]);

  const [goalKey, setGoalKey] = useState(muscleGoal.goal_key);
  const [open, setOpen] = useState<Spot | null>(null);
  const [picking, setPicking] = useState<{ minutes: Length; index: number | null } | null>(null);
  const [drag, setDrag] = useState<Spot | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const closePicker = useCallback(() => setPicking(null), []);

  const setSlots = (minutes: Length, slots: DaySlot[]) => setEdits((e) => ({ ...e, [minutes]: { ...days[minutes], slots } }));

  async function save(list: DayPlan[]) {
    setSaving(true);
    setError(null);
    const failed = await saveDayPlans(list, catalog);
    // On a failure the edits stay, so Save again is the retry.
    if (!failed) await onSaved();
    setSaving(false);
    if (failed) return setError(failed);
    setEdits((e) => {
      const rest = { ...e };
      for (const p of list) delete rest[p.minutes];
      return rest;
    });
  }

  function pick(p: Pick) {
    if (!picking) return;
    const { minutes, index } = picking;
    const { slots } = days[minutes];
    if (index === null) {
      setSlots(minutes, [...slots, { ...p, reps: [10, 10, 10], rest: 90, strength: null }]);
      setOpen({ minutes, index: slots.length });
    } else {
      setSlots(minutes, slots.map((s, i) => (i === index ? { ...s, ...p } : s)));
    }
    setPicking(null);
  }

  /** Within a length a slot moves; onto another length it's copied. */
  function drop(minutes: Length, at: number) {
    if (!drag) return;
    const slot = days[drag.minutes].slots[drag.index];
    const next = [...days[minutes].slots];
    if (drag.minutes === minutes) {
      next.splice(drag.index, 1);
      next.splice(at > drag.index ? at - 1 : at, 0, slot);
    } else {
      next.splice(at, 0, slot);
    }
    setSlots(minutes, next);
    setOpen(null);
    setDrag(null);
  }

  const using = LENGTHS.flatMap((m) => programsUsing(programs, dayType, m));
  const picked = picking && picking.index !== null ? days[picking.minutes].slots[picking.index] : null;

  return (
    <div className="flex h-full flex-col">
      <SheetBar
        title={recipe.display_name}
        closeIcon="back"
        onClose={() => nav('/recipes')}
        actionLabel={saving ? 'Saving…' : 'Save'}
        actionDisabled={saving || changed.length === 0}
        onAction={() => save(changed.map((m) => days[m]))}
      />
      <div className="@container flex-1 overflow-y-auto px-6 pb-16 pt-2">
        <div className="mx-auto flex max-w-6xl flex-col gap-5">
          <div className="flex flex-col items-center gap-3">
            <Segmented label="Goal" value={goalKey} onChange={setGoalKey} options={goals.map((g) => ({ value: g.goal_key, label: g.display_name }))} />
            <p className="max-w-xl text-center text-[13px] leading-[18px] text-slate-500">
              {isStrength(goalKey)
                ? 'Strength reps and rest follow the muscle numbers on their own. Change one here to give it its own.'
                : inSplits.length
                  ? `Used in ${inSplits.join(', ')}.`
                  : 'No split has this day yet.'}
            </p>
          </div>
          {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-[15px] text-red-600">{error}</p>}
          {using.length > 0 && changed.length > 0 && (
            <p className="rounded-2xl bg-amber-50 px-4 py-3 text-[15px] text-amber-800">
              Saving also updates the programs already using this day.
            </p>
          )}

          <div className="grid items-start gap-3 @2xl:grid-cols-3">
            {LENGTHS.map((minutes) => (
              <Column
                key={minutes}
                day={days[minutes]}
                state={edits[minutes] && !same(edits[minutes], saved[minutes]) ? 'Not saved' : plans.some((p) => p.day_type === dayType && p.minutes === minutes) ? 'Draft' : 'From the old recipe'}
                goalKey={goalKey}
                catalog={catalog}
                open={open?.minutes === minutes ? open.index : null}
                drag={drag}
                saving={saving}
                onOpen={(index) => setOpen(index === null ? null : { minutes, index })}
                onSlots={(slots) => setSlots(minutes, slots)}
                onCopy={(slot, to) => setSlots(to, [...days[to].slots, slot])}
                onPick={(index) => setPicking({ minutes, index })}
                onDrag={(index) => setDrag(index === null ? null : { minutes, index })}
                onDrop={(at) => drop(minutes, at)}
                onDone={() => save([{ ...days[minutes], done: !days[minutes].done }])}
              />
            ))}
          </div>

          <RowGroup>
            <Row title="Name and old recipe" subtitle="The recipe still builds any program you haven't reviewed" onPress={() => nav(`/recipes/${recipe.id}/recipe`)} />
          </RowGroup>
        </div>
      </div>

      {picking && (
        <SlotPicker
          title={picked ? 'Change muscle' : `Add to ${picking.minutes} min`}
          catalog={catalog}
          current={picked && pickOf(picked)}
          onPick={pick}
          onClose={closePicker}
        />
      )}
    </div>
  );
}

function Column({ day, state, goalKey, catalog, open, drag, saving, onOpen, onSlots, onCopy, onPick, onDrag, onDrop, onDone }: {
  day: DayPlan;
  /** What to call it until it's finished. */
  state: string;
  goalKey: string;
  catalog: Catalog;
  open: number | null;
  drag: Spot | null;
  saving: boolean;
  onOpen: (index: number | null) => void;
  onSlots: (slots: DaySlot[]) => void;
  onCopy: (slot: DaySlot, to: Length) => void;
  onPick: (index: number | null) => void;
  onDrag: (index: number | null) => void;
  onDrop: (at: number) => void;
  onDone: () => void;
}) {
  const { minutes, slots, done } = day;
  const est = dayMinutes(slots, goalKey);
  const over = isTooLong(est, minutes);
  const sets = slots.reduce((n, s) => n + s.reps.length, 0);
  const [dropAt, setOver] = useState<number | null>(null);
  const at = drag ? dropAt : null;

  const set = (i: number, slot: DaySlot) => onSlots(slots.map((s, j) => (j === i ? slot : s)));
  const move = (i: number, to: number) => {
    const next = [...slots];
    next.splice(to, 0, ...next.splice(i, 1));
    onSlots(next);
    onOpen(to);
  };

  return (
    <section aria-label={`${minutes} minutes`} className="overflow-hidden rounded-[20px] border border-slate-200 bg-white">
      <div className="flex flex-col gap-2 p-4 pb-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-xl font-bold tabular-nums">{minutes} min</h2>
          <span className={`text-[13px] font-semibold ${done && state !== 'Not saved' ? 'text-emerald-600' : state === 'Not saved' ? 'text-amber-600' : 'text-slate-500'}`}>
            {done && state !== 'Not saved' ? 'Finished' : state}
          </span>
        </div>
        <span className="h-1.5 overflow-hidden rounded-full bg-slate-100">
          <span className={`block h-full rounded-full ${over ? 'bg-amber-500' : 'bg-accent'}`} style={{ width: `${Math.min(100, (est / minutes) * 100)}%` }} />
        </span>
        <p className={`text-[13px] tabular-nums ${over ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>
          About {est} min{over ? `, ${est - minutes} over` : ''} · {sets} sets
        </p>
      </div>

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
            draggable={open !== i}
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
            <SlotLine slot={s} goalKey={goalKey} catalog={catalog} open={open === i} onPress={() => onOpen(open === i ? null : i)} />
            {open === i && (
              <SlotEditor slot={s} goalKey={goalKey} onChange={(next) => set(i, next)}>
                <Pill onPress={() => onPick(i)}>Change muscle</Pill>
                {LENGTHS.filter((m) => m !== minutes).map((m) => (
                  <Pill key={m} onPress={() => onCopy(s, m)}>Copy to {m} min</Pill>
                ))}
                <Pill disabled={i === 0} onPress={() => move(i, i - 1)}>Move up</Pill>
                <Pill disabled={i === slots.length - 1} onPress={() => move(i, i + 1)}>Move down</Pill>
                <Pill danger onPress={() => { onSlots(slots.filter((_, j) => j !== i)); onOpen(null); }}>Remove</Pill>
              </SlotEditor>
            )}
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-3 p-4 pt-2">
        <button type="button" onClick={() => onPick(null)} className="flex h-11 items-center justify-center gap-2 rounded-2xl bg-accent-tint text-[15px] font-semibold text-accent-text hover:bg-accent/40">
          <Icon name="plus" size={14} width={3} /> Add slot
        </button>
        <button
          type="button"
          aria-pressed={done}
          disabled={saving || slots.length === 0}
          onClick={onDone}
          className={`flex h-11 items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold disabled:opacity-50 ${done ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-slate-900 text-white hover:bg-slate-700'}`}
        >
          {done && <Icon name="check" size={15} width={3} />}
          {done ? 'Finished' : 'Mark finished'}
        </button>
      </div>
    </section>
  );
}
