import { useState } from 'react';
import type { ContentSplit } from '../../lib/content';
import { savePrograms, usePrograms, type Programs } from './programs';
import { ScenarioGrid } from './ScenarioGrid';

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
      <div>
        <h1 className="text-[28px] font-bold leading-9 tracking-tight">Program preview</h1>
        <p className="text-[15px] text-slate-500">Every program people can get. The ones you review go into the app exactly as you see them.</p>
      </div>
      <div className="flex flex-col gap-2 rounded-[20px] bg-slate-100 p-4">
        <span className="text-[17px] font-semibold tabular-nums">{done} of {all.length} reviewed</span>
        <span className="h-2 overflow-hidden rounded-full bg-white">
          <span className="block h-full rounded-full bg-accent" style={{ width: `${all.length ? (done / all.length) * 100 : 0}%` }} />
        </span>
        <span className="text-[13px] text-slate-500">Ready means every day in it is finished, so it only needs your OK.</span>
      </div>
      {counts.map((n) => section(`${n} ${n === 1 ? 'day' : 'days'} a week`, live.filter((s) => s.min_days === n)))}
      {off.length > 0 && section('Turned off', off)}
    </div>
  );
}

function SplitCard({ split, data }: { split: ContentSplit; data: Programs }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scenarios = data.scenarios(split);
  const ready = scenarios.filter((s) => data.statusOf(s) === 'ready');

  async function approve() {
    setSaving(true);
    setError(await savePrograms(ready.map((scenario) => ({ scenario, days: data.programOf(scenario), reviewed: true }))));
    setSaving(false);
    data.reload();
  }

  return (
    <section aria-label={split.display_name} className="flex flex-col gap-3 rounded-[20px] border border-slate-200 bg-white p-4">
      <h3 className="text-[17px] font-semibold leading-[23px]">{split.display_name}</h3>
      <ScenarioGrid scenarios={scenarios} statusOf={data.statusOf} />
      {ready.length > 1 && (
        <button type="button" disabled={saving} onClick={approve} className="h-11 rounded-2xl bg-slate-900 text-[15px] font-semibold text-white hover:bg-slate-700 disabled:opacity-50">
          {saving ? 'Saving…' : `Mark all ${ready.length} ready ones reviewed`}
        </button>
      )}
      {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
    </section>
  );
}
