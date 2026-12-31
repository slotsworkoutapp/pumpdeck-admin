import { Link } from 'react-router-dom';
import { Icon } from '../../components/appUi';
import type { ContentSplit } from '../../lib/content';
import { usePrograms, type Programs } from './programs';
import { ScenarioGrid } from './ScenarioGrid';
import { byWeekday } from './week';

/** Every program people can end up with, and which ones you've checked. */
export default function ProgramsList() {
  const { error, data } = usePrograms();
  if (error) return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  if (!data) return <div className="p-8 text-slate-400">Loading…</div>;

  const live = data.splits.filter((s) => s.enabled);
  const off = data.splits.filter((s) => !s.enabled);
  const all = live.flatMap(data.scenarios);
  const done = all.filter((s) => data.statusOf(s) === 'reviewed').length;
  const counts = [...new Set(live.map((s) => s.min_days))].sort((a, b) => a - b);

  const section = (title: string, list: ContentSplit[]) => (
    <section key={title} className="flex flex-col gap-3">
      <h2 className="text-[15px] font-semibold text-slate-500">{title}</h2>
      <div className="grid items-start gap-3 @2xl:grid-cols-2">
        {list.map((s) => <SplitCard key={s.key} split={s} data={data} />)}
      </div>
    </section>
  );

  return (
    <div className="@container mx-auto flex max-w-5xl flex-col gap-7 p-6 pb-16">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-9 tracking-tight">Programs</h1>
          <p className="text-[15px] text-slate-500">Every program people can get. Each has its own days, so a change to one never touches another.</p>
        </div>
        <Link to="/programs/new" className="flex h-11 shrink-0 items-center gap-2 rounded-full bg-slate-900 px-5 text-[15px] font-semibold text-white hover:bg-slate-700">
          <Icon name="plus" size={16} width={2.5} /> New program
        </Link>
      </div>
      <div className="flex flex-col gap-2 rounded-[20px] bg-slate-100 p-4">
        <span className="text-[17px] font-semibold tabular-nums">{done} of {all.length} reviewed</span>
        <span className="h-2 overflow-hidden rounded-full bg-white">
          <span className="block h-full rounded-full bg-accent" style={{ width: `${all.length ? (done / all.length) * 100 : 0}%` }} />
        </span>
        <span className="text-[13px] text-slate-500">What you save is live in the app, reviewed or not. Reviewed ones are locked until you unlock them.</span>
      </div>
      {counts.map((n) => section(`${n} ${n === 1 ? 'day' : 'days'} a week`, live.filter((s) => s.min_days === n)))}
      {off.length > 0 && section('Turned off', off)}
    </div>
  );
}

function SplitCard({ split, data }: { split: ContentSplit; data: Programs }) {
  const days = [...split.day_assignments].sort(byWeekday);
  return (
    <section aria-label={split.display_name} className="flex flex-col gap-3 rounded-[20px] border border-slate-200 bg-white p-4">
      <div>
        <h3 className="text-[17px] font-semibold leading-[23px]">{split.display_name}</h3>
        <p className="text-[13px] leading-[18px] text-slate-500">{days.map((d) => d.day_name || 'Unnamed').join(' · ')}</p>
      </div>
      <ScenarioGrid scenarios={data.scenarios(split)} statusOf={data.statusOf} />
    </section>
  );
}
