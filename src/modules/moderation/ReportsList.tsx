import { useState } from 'react';
import { useModerationReports, type ModerationReport } from '../../lib/content';
import { supabase } from '../../lib/supabase';
import { Pill, Segmented } from '../programs/dayParts';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
/** How many copyright strikes the Terms allow before the account comes down. */
const MAX_STRIKES = 3;

/** What people have reported in the app, until each is marked handled. */
export default function ReportsList() {
  const { rows, error, reload } = useModerationReports();
  const [tab, setTab] = useState<'open' | 'handled'>('open');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (error && !rows) return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  if (!rows) return <div className="p-8 text-slate-400">Loading…</div>;

  const open = rows.filter((r) => !r.resolved_at);
  const handled = rows.filter((r) => r.resolved_at);
  const shown = tab === 'open' ? open : handled;

  async function act(fn: string, params: Record<string, unknown>, question?: string) {
    if (question && !confirm(question)) return;
    setBusy(true);
    const { error } = await supabase.rpc(fn, params);
    setBusy(false);
    setFailure(error ? `That didn't work: ${error.message}` : null);
    if (!error) reload();
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 p-6 pb-16">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-9 tracking-tight">Moderation</h1>
          <p className="text-[15px] text-slate-500">Exercises and people reported in the app. Mark a report handled once you've dealt with it.</p>
        </div>
        <button type="button" onClick={reload} className="h-11 shrink-0 rounded-full border border-slate-200 px-5 text-[15px] font-semibold hover:bg-slate-100">Refresh</button>
      </div>

      <div className="flex">
        <Segmented label="Reports" value={tab} onChange={setTab} options={[{ value: 'open', label: `Open ${open.length}` }, { value: 'handled', label: `Handled ${handled.length}` }]} />
      </div>

      {(failure ?? error) && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-[15px] text-red-600">{failure ?? `Couldn't refresh: ${error}`}</p>}

      {shown.length === 0 ? (
        <p className="rounded-[20px] bg-slate-100 px-4 py-12 text-center text-[15px] text-slate-500">{tab === 'open' ? 'Nothing to deal with.' : 'Nothing handled yet.'}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {shown.map((r) => <ReportCard key={r.report_id} report={r} busy={busy} act={act} />)}
        </div>
      )}

      <p className="text-[13px] leading-[18px] text-slate-500">
        Removing a video takes it off the exercise everywhere it's been added. The exercise stays, and its owner sees a note. Taking someone down hides their profile and everything they've shared. Your Terms say {MAX_STRIKES} copyright strikes means the account comes down.
      </p>
    </div>
  );
}

function ReportCard({ report: r, busy, act }: { report: ModerationReport; busy: boolean; act: (fn: string, params: Record<string, unknown>, question?: string) => void }) {
  const handle = r.target_username ? `@${r.target_username}` : 'this person';
  const isExercise = r.kind === 'exercise';
  const strikes = `${r.target_strikes} strike${r.target_strikes === 1 ? '' : 's'}`;
  const strikeTone = r.target_strikes >= MAX_STRIKES ? 'bg-red-50 text-red-600' : r.target_strikes > 0 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500';
  return (
    <article className="flex flex-col gap-3 rounded-[20px] border border-slate-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-slate-500">{isExercise ? 'Exercise' : 'Person'}</p>
          <h2 className="break-words text-[17px] font-semibold leading-[23px]">{isExercise ? (r.exercise_name ?? 'Deleted exercise') : handle}</h2>
          <p className="text-[13px] text-slate-500">
            {isExercise ? `By ${handle}` : r.target_display_name}
            {r.reporter_username && `${isExercise || r.target_display_name ? ' · ' : ''}Reported by @${r.reporter_username}`}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className="text-[13px] tabular-nums text-slate-500">{when(r.created_at)}</span>
          <span className={`rounded-full px-2.5 py-0.5 text-[13px] font-semibold ${strikeTone}`}>{strikes}</span>
        </div>
      </div>

      <div className="rounded-2xl bg-slate-100 px-4 py-3 text-[15px] leading-5">
        <p className="font-semibold">{r.reason}</p>
        {r.details && <p className="mt-1 whitespace-pre-wrap break-words text-slate-600">{r.details}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {isExercise && r.exercise_id && (
          <Pill disabled={busy} onPress={() => act('mod_remove_media_everywhere', { p_owner: r.exercise_owner_id, p_exercise: r.exercise_id }, "Remove this exercise's video everywhere it's been added? The video can't be brought back. The exercise stays, and its owner sees a note.")}>Remove video</Pill>
        )}
        <Pill disabled={busy || !r.target_user_id} onPress={() => act('mod_record_strike', { p_user: r.target_user_id }, `Give ${handle} a copyright strike? They have ${r.target_strikes} now.`)}>Add strike</Pill>
        <Pill danger disabled={busy || !r.target_user_id} onPress={() => act('mod_take_down_user', { p_user: r.target_user_id }, `Take down ${handle}? This hides their profile and everything they've shared.`)}>Take down person</Pill>
        <button
          type="button"
          disabled={busy}
          onClick={() => act('mod_resolve_report', { p_report: r.report_id, p_resolved: !r.resolved_at })}
          className={`ml-auto h-9 rounded-full px-4 text-[13px] font-semibold disabled:opacity-50 ${r.resolved_at ? 'bg-slate-100 hover:bg-slate-200' : 'bg-slate-900 text-white hover:bg-slate-700'}`}
        >
          {r.resolved_at ? 'Open again' : 'Mark handled'}
        </button>
      </div>
    </article>
  );
}
