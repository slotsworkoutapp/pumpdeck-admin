import { useState } from 'react';
import { Icon, Row, RowGroup, Section, SidePanel } from '../../components/appUi';
import type { LockedDay } from '../../lib/content';
import { SlotPicture } from './dayParts';
import { isDay, type DayAt, type Programs, type Scenario } from './programs';
import { byWeekday, WEEKDAY_NAME } from './week';

/** "push_b" and "push" are the same kind of day. */
const kindOf = (dayType: string | null) => dayType?.replace(/_[ab]$/, '') ?? null;

/** Tick the days, in any program, that should get this day's slots too. */
export function CopyDayPanel({ from, day, data, unsaved, onDone, onClose }: { from: Scenario; day: LockedDay; data: Programs; /** Changes on the page that would be left behind. */ unsaved: boolean; onDone: (message: string) => void; onClose: () => void }) {
  const [to, setTo] = useState<DayAt[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const all = data.splits.flatMap((split) => {
    const at = data.goals.map((g) => data.scenarioOf(split, from.minutes, g));
    // Locked for either goal: copying would leave the two with different exercises.
    const locked = at.some((s) => data.reviewed[s.id]);
    return [...data.programOf(at[0])].sort(byWeekday).map((d) => ({ key: split.key, weekday: d.weekday, split, day: d, locked }));
  }).filter((d) => !isDay({ key: from.split.key, weekday: day.weekday })(d));
  const same = all.filter((d) => kindOf(day.dayType) !== null && kindOf(d.day.dayType) === kindOf(day.dayType));

  async function copy() {
    setSaving(true);
    const error = await data.save(data.copiesOf(from, day.weekday, to));
    setSaving(false);
    if (error) return setError(error);
    onDone(`Copied ${day.dayName} to ${to.length === 1 ? '1 day' : `${to.length} days`}.`);
  }

  const row = (d: (typeof all)[number], title: string, subtitle: string) => {
    const on = to.some(isDay(d));
    return (
      <Row
        key={`${d.key}|${d.weekday}`}
        title={title}
        subtitle={d.locked ? `${subtitle} · Reviewed, unlock it first` : subtitle}
        leading={<SlotPicture muscleId={null} group={d.day.slots[0]?.group ?? null} catalog={data.catalog} size={36} />}
        trailing={on && <Icon name="check" size={18} width={2.5} className="text-accent-text" />}
        chevron={false}
        onPress={d.locked ? undefined : () => setTo(on ? to.filter((x) => !isDay(d)(x)) : [...to, { key: d.key, weekday: d.weekday }])}
      />
    );
  };

  return (
    <SidePanel title={`Copy ${day.dayName} to…`} onClose={onClose}>
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-4 [&>*]:shrink-0">
        <p className="text-[15px] leading-5 text-slate-500">
          Replaces what’s in the days you tick, at {from.minutes} minutes, for {data.goals.map((g) => g.display_name).join(' and ')}. They keep their names, and after that each is its own again.
        </p>
        {same.length > 0 && <Section title="Same kind of day"><RowGroup>{same.map((d) => row(d, d.day.dayName, `${d.split.display_name} · ${WEEKDAY_NAME[d.weekday]}`))}</RowGroup></Section>}
        {data.splits.map((split) => {
          const rest = all.filter((d) => d.key === split.key && !same.includes(d));
          return rest.length > 0 && <Section key={split.key} title={split.display_name}><RowGroup>{rest.map((d) => row(d, d.day.dayName, WEEKDAY_NAME[d.weekday]))}</RowGroup></Section>;
        })}
      </div>
      <div className="flex flex-col gap-2 border-t border-slate-200 p-4">
        {error && <p role="alert" className="text-[15px] text-red-600">{error}</p>}
        {unsaved && <p className="text-[15px] text-amber-700">Save your changes on this program first.</p>}
        <button type="button" disabled={saving || unsaved || !to.length} onClick={copy} className="h-12 rounded-2xl bg-slate-900 text-[17px] font-semibold text-white hover:bg-slate-700 disabled:opacity-40">
          {saving ? 'Copying…' : to.length ? `Copy to ${to.length === 1 ? '1 day' : `${to.length} days`}` : 'Tick a day'}
        </button>
      </div>
    </SidePanel>
  );
}
