import { useState, type ReactNode } from 'react';
import { Icon } from '../../components/appUi';
import { BodyCrop, GroupCrop } from '../../components/BodyCrop';
import type { Catalog } from '../../lib/content';
import { isStrength, slotInfo, targetFor, withSets, withTarget, type DaySlot } from '../../lib/dayPlans';
import { formatRest } from '../exercises/editor/RestPicker';

/** A slot's muscle lit on a small body: one muscle, or the whole group. */
export function SlotPicture({ muscleId, group, catalog, size = 40 }: { muscleId: string | null; group: string | null; catalog: Catalog; size?: number }) {
  const muscle = muscleId ? catalog.musclesById.get(muscleId) : undefined;
  return (
    <span className="block shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white" style={{ width: size, height: size }}>
      {muscle ? <BodyCrop muscles={[muscle]} size={size - 2} /> : group && <GroupCrop group={group} muscles={catalog.muscles} size={size - 2} />}
    </span>
  );
}

/** The app's boxed − / +, with the number to type in between. */
export function Stepper({ label, value, onChange, min, max, step = 1, format }: { label: string; value: number; onChange: (n: number) => void; min: number; max: number; step?: number; format?: (n: number) => string }) {
  const to = (n: number) => onChange(Math.min(max, Math.max(min, n)));
  const btn = 'grid size-9 place-items-center text-accent-text hover:bg-slate-100 disabled:opacity-30';
  return (
    <span role="group" aria-label={label} className="flex shrink-0 items-center overflow-hidden rounded-xl border border-slate-200 bg-white">
      <button type="button" aria-label={`Less ${label}`} disabled={value <= min} onClick={() => to(value - step)} className={btn}>
        <Icon name="minus" size={14} width={2.5} />
      </button>
      {format ? (
        <span className="w-11 text-center text-[15px] font-semibold tabular-nums">{format(value)}</span>
      ) : (
        <input
          inputMode="numeric"
          aria-label={label}
          value={value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const n = parseInt(e.target.value, 10);
            if (Number.isFinite(n)) to(n);
          }}
          className="w-9 text-center text-[15px] font-semibold tabular-nums outline-none focus:bg-selected"
        />
      )}
      <button type="button" aria-label={`More ${label}`} disabled={value >= max} onClick={() => to(value + step)} className={btn}>
        <Icon name="plus" size={14} width={2.5} />
      </button>
    </span>
  );
}

/** Two or three choices in one grey pill, the picked one white. */
export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-full bg-slate-100 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`flex-1 whitespace-nowrap rounded-full px-5 py-1.5 text-[15px] font-semibold ${o.value === value ? 'bg-white shadow-sm' : 'text-slate-500 hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A small grey (or red) pill button, for what you can do with a slot. */
export function Pill({ children, onPress, danger, disabled }: { children: ReactNode; onPress: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPress}
      className={`rounded-full bg-white px-3 py-1.5 text-[13px] font-semibold ring-1 ring-inset ring-slate-200 hover:bg-slate-50 disabled:opacity-35 ${danger ? 'text-red-600' : 'text-accent-text'}`}
    >
      {children}
    </button>
  );
}

export function SlotLine({ slot, index, goalKey, catalog, open, note, onPress }: { slot: DaySlot; /** Its place in the day. */ index: number; goalKey: string; catalog: Catalog; open: boolean; note?: string | null; /** Left out when it's locked: it only shows. */ onPress?: () => void }) {
  const { reps, rest } = targetFor(slot, goalKey, index);
  const { name, group } = slotInfo(slot, catalog);
  // A variation lights the muscle it trains (Leg Curl: hamstrings), not its whole group.
  const muscleId = slot.muscleId ?? (slot.familyKey && catalog.exercises.find((e) => e.movement_family_key === slot.familyKey && e.primary_muscle_id)?.primary_muscle_id) ?? null;
  const uniform = reps.every((r) => r === reps[0]);
  return (
    <button type="button" aria-expanded={onPress && open} disabled={!onPress} onClick={onPress} className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left enabled:hover:bg-slate-50">
      <SlotPicture muscleId={muscleId} group={group} catalog={catalog} />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold leading-5">{name}</span>
        <span className="block text-[13px] tabular-nums leading-[18px] text-slate-500">
          {reps.length} × {uniform ? reps[0] : reps.join(', ')} · {formatRest(rest)} rest
          {note && <span className="font-semibold text-accent-text"> · {note}</span>}
        </span>
      </span>
      {onPress && <Icon name="next" size={13} width={2.5} className={`text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`} />}
    </button>
  );
}

const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-center justify-between gap-2">
    <span className="text-[15px]">{label}</span>
    {children}
  </div>
);

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Sets, reps and rest, opened in place under the slot as in the app. */
export function SlotEditor({ slot, index, goalKey, onChange, children }: { slot: DaySlot; index: number; goalKey: string; onChange: (s: DaySlot) => void; children: ReactNode }) {
  const { reps, rest } = targetFor(slot, goalKey, index);
  const put = (change: { reps?: number[]; rest?: number }) => onChange(withTarget(slot, goalKey, index, change));
  const [each, setEach] = useState(() => reps.some((r) => r !== reps[0]));
  const split = each || reps.some((r) => r !== reps[0]);
  return (
    <div className="flex flex-col gap-2.5 px-4 pb-4 pt-1">
      <Line label="Sets"><Stepper label="sets" value={reps.length} min={1} max={10} onChange={(n) => onChange(withSets(slot, n, goalKey, index))} /></Line>
      {split ? (
        reps.map((r, i) => (
          <Line key={i} label={`Set ${i + 1} reps`}>
            <Stepper label={`reps in set ${i + 1}`} value={r} min={1} max={100} onChange={(v) => put({ reps: reps.map((x, j) => (j === i ? v : x)) })} />
          </Line>
        ))
      ) : (
        <Line label="Reps"><Stepper label="reps" value={reps[0]} min={1} max={100} onChange={(v) => put({ reps: reps.map(() => v) })} /></Line>
      )}
      <Line label="Rest"><Stepper label="rest" value={rest} min={0} max={600} step={15} format={clock} onChange={(v) => put({ rest: v })} /></Line>
      {reps.length > 1 && (
        <button
          type="button"
          onClick={() => {
            if (split) put({ reps: reps.map(() => reps[0]) });
            setEach(!split);
          }}
          className="self-start text-[13px] font-semibold text-accent-text hover:underline"
        >
          {split ? 'Same reps every set' : 'Different reps each set'}
        </button>
      )}
      {isStrength(goalKey) && slot.strength && (
        <button type="button" onClick={() => { onChange({ ...slot, strength: null }); setEach(false); }} className="self-start text-[13px] font-semibold text-accent-text hover:underline">
          Go back to the usual strength numbers
        </button>
      )}
      <div className="flex flex-wrap gap-1.5 pt-1">{children}</div>
    </div>
  );
}
