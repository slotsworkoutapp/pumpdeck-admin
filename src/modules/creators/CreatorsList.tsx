import { Link } from 'react-router-dom';
import { Icon } from '../../components/appUi';
import { useCreatorPayouts, type CreatorPayout } from '../../lib/content';

const money = (n: number) => `$${n.toFixed(2)}`;

/** Everyone with a code, and what each has brought in. */
export default function CreatorsList() {
  const { rows, error } = useCreatorPayouts();
  if (error) return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  if (!rows) return <div className="p-8 text-slate-400">Loading…</div>;
  const sum = (pick: (r: CreatorPayout) => number) => rows.reduce((t, r) => t + pick(r), 0);

  return (
    <div className="@container mx-auto flex max-w-6xl flex-col gap-6 p-6 pb-16">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-9 tracking-tight">Creators</h1>
          <p className="text-[15px] text-slate-500">Each one has a code. They get credit when someone new types it in while setting up the app.</p>
        </div>
        <Link to="/creators/new" className="flex h-11 shrink-0 items-center gap-2 rounded-full bg-slate-900 px-5 text-[15px] font-semibold text-white hover:bg-slate-700">
          <Icon name="plus" size={16} width={2.5} /> New creator
        </Link>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-[20px] bg-slate-100 px-4 py-12 text-center text-[15px] text-slate-500">No creators yet. Add one and give them a code to share.</p>
      ) : (
        <>
          <section className="flex flex-col gap-2">
            <div className="grid grid-cols-3 rounded-[20px] bg-slate-100 py-4">
              <Total label="Signups" value={String(sum((r) => r.signups))} />
              <Total label="Have paid" value={String(sum((r) => r.paid_conversions))} />
              <Total label="Owed, about" value={money(sum((r) => r.est_owed))} />
            </div>
            <p className="text-[13px] leading-[18px] text-slate-500">
              Owed is a guide, not an invoice: one billing period for each person who has paid, at today's prices, after Apple's 15%, times the creator's share.
            </p>
          </section>

          <div className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3">
            {rows.map((r) => <CreatorCard key={r.creator_id} row={r} />)}
          </div>
        </>
      )}
    </div>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-l border-slate-300/60 px-4 first:border-l-0">
      <span className="block text-[22px] font-bold leading-7 tabular-nums">{value}</span>
      <span className="block text-[13px] text-slate-500">{label}</span>
    </div>
  );
}

function CreatorCard({ row: r }: { row: CreatorPayout }) {
  const numbers = [
    ['Signups', r.signups],
    ['Have paid', r.paid_conversions],
    ['Subscribed now', r.active_subs],
  ];
  return (
    <Link to={`/creators/${r.creator_id}`} className="flex flex-col gap-3 rounded-[20px] border border-slate-200 bg-white p-4 hover:border-accent">
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block truncate text-[17px] font-semibold leading-[23px]">{r.name}</span>
          <span className="block truncate text-[13px] text-slate-500">{r.email ?? 'No email'}</span>
        </span>
        <span className={`shrink-0 rounded-full px-3 py-1 font-mono text-[13px] font-semibold ${r.active ? 'bg-accent-tint text-accent-text' : 'bg-slate-100 text-slate-500'}`}>{r.code}</span>
      </span>
      <span className="grid grid-cols-3 gap-2">
        {numbers.map(([label, n]) => (
          <span key={label} className="flex flex-col rounded-[14px] bg-slate-100 px-3 py-2">
            <span className="text-[17px] font-semibold tabular-nums">{n}</span>
            <span className="text-[13px] leading-4 text-slate-500">{label}</span>
          </span>
        ))}
      </span>
      <span className="flex items-center justify-between text-[15px]">
        <span className="text-slate-500">{Number((r.payout_rate * 100).toFixed(1))}% share{r.active ? '' : ' · Not active'}</span>
        <span className="font-semibold tabular-nums">{money(r.est_owed)} owed</span>
      </span>
    </Link>
  );
}
