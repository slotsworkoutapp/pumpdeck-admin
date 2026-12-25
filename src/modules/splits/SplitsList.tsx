import { Link } from 'react-router-dom';
import { Icon } from '../../components/appUi';
import { useGoals, useLockedPrograms, useSplits, type ContentSplit } from '../../lib/content';
import { LENGTHS } from '../../lib/dayPlans';
import { byWeekday, WeekStrip } from './week';

/** The splits people pick from, by days a week. */
export default function SplitsList() {
  const { splits, error: e1 } = useSplits();
  const { goals, error: e2 } = useGoals();
  const { reviewed, locks, error: e3 } = useLockedPrograms();
  const error = e1 ?? e2 ?? e3;
  if (error) return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  if (!splits || !goals || !locks) return <div className="p-8 text-slate-400">Loading…</div>;

  const live = splits.filter((s) => s.enabled);
  const off = splits.filter((s) => !s.enabled);
  const counts = [...new Set(live.map((s) => s.min_days))].sort((a, b) => a - b);
  const programs = LENGTHS.length * goals.filter((g) => g.enabled).length;

  const section = (title: string, list: ContentSplit[]) => (
    <section key={title} className="flex flex-col gap-3">
      <h2 className="text-[15px] font-semibold text-slate-500">{title}</h2>
      <div className="grid gap-3 @2xl:grid-cols-2">
        {list.map((s) => (
          <SplitCard key={s.key} split={s} programs={programs} reviewed={Object.keys(reviewed).filter((id) => reviewed[id] && id.startsWith(`${s.key}|`)).length} />
        ))}
      </div>
    </section>
  );

  return (
    <div className="@container mx-auto flex max-w-5xl flex-col gap-7 p-6 pb-16">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-9 tracking-tight">Splits</h1>
          <p className="text-[15px] text-slate-500">The weeks people choose from when they build a program.</p>
        </div>
        <Link to="/splits/new" className="flex h-11 shrink-0 items-center gap-2 rounded-full bg-slate-900 px-5 text-[15px] font-semibold text-white hover:bg-slate-700">
          <Icon name="plus" size={16} width={2.5} /> New split
        </Link>
      </div>
      {counts.map((n) => section(`${n} ${n === 1 ? 'day' : 'days'} a week`, live.filter((s) => s.min_days === n)))}
      {off.length > 0 && section('Turned off', off)}
    </div>
  );
}

function SplitCard({ split, programs, reviewed }: { split: ContentSplit; programs: number; reviewed: number }) {
  const days = [...split.day_assignments].sort(byWeekday);
  const noDay = days.filter((d) => !d.day_type).length;
  const all = reviewed >= programs;
  return (
    <Link to={`/splits/${split.key}`} className="flex flex-col gap-3 rounded-[20px] border border-slate-200 bg-white p-4 hover:border-accent">
      <span>
        <span className="block text-[17px] font-semibold leading-[23px]">{split.display_name}</span>
        {split.blurb && <span className="block text-[13px] leading-[18px] text-slate-500">{split.blurb}</span>}
      </span>
      <WeekStrip on={days.map((d) => d.weekday)} size={34} />
      <span className="text-[15px] leading-5">{days.map((d) => d.day_name || 'Unnamed').join(' · ')}</span>
      <span className="mt-auto flex items-center gap-1.5 text-[13px] font-semibold">
        {noDay > 0 ? (
          <span className="text-amber-700">{noDay === 1 ? '1 day has' : `${noDay} days have`} no workout chosen</span>
        ) : (
          <span className={`flex items-center gap-1.5 tabular-nums ${all ? 'text-emerald-600' : 'text-slate-500'}`}>
            {all && <Icon name="check" size={13} width={3} />}
            {reviewed} of {programs} programs reviewed
          </span>
        )}
      </span>
    </Link>
  );
}
