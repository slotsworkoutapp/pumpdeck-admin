import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Icon, Section, SidePanel } from '../../components/appUi';
import { updateFeedback, useFeedback, type FeedbackPriority, type FeedbackRow, type FeedbackStatus } from '../../lib/content';
import { supabase } from '../../lib/supabase';
import { Pill, Segmented } from '../programs/dayParts';

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const sender = (r: FeedbackRow) => (r.username ? `@${r.username}` : (r.display_name ?? 'Someone'));

type Change = { status?: FeedbackStatus; priority?: FeedbackPriority; note?: string };
type Kind = 'all' | FeedbackRow['kind'];

const COLUMNS: { status: FeedbackStatus; label: string; dot: string; empty: string }[] = [
  { status: 'new', label: 'New', dot: 'bg-accent', empty: 'Nothing new' },
  { status: 'open', label: 'Working on it', dot: 'bg-amber-500', empty: 'Drag here when you start on it' },
  { status: 'done', label: 'Done', dot: 'bg-emerald-600', empty: 'Drag here when it is finished' },
  { status: 'dismissed', label: 'Not doing', dot: 'bg-slate-400', empty: 'Drag here to pass on it' },
];
const PRIORITIES: { value: FeedbackPriority; label: string }[] = [
  { value: 'high', label: 'High' },
  { value: 'normal', label: 'Normal' },
  { value: 'low', label: 'Low' },
];
const rank = (r: FeedbackRow) => PRIORITIES.findIndex((p) => p.value === r.priority);
/** A long column starts with this many cards. */
const SHOWN = 20;

/** What people send from the app, as a board: a column for each stage, cards dragged between them. */
export default function FeedbackList() {
  const { rows: saved, error, reload } = useFeedback();
  /** Changes on their way to the server, so a card moves at once. */
  const [pending, setPending] = useState<Record<string, Partial<FeedbackRow>>>({});
  const [kind, setKind] = useState<Kind>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  // The ref is right at once, so even a quick flick lands; the state only draws
  // it, a moment later (Chrome can drop a drag if the page redraws as it starts).
  const dragged = useRef<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => setPending({}), [saved]);
  const close = useCallback(() => setOpenId(null), []);
  const rows = useMemo(
    () => saved?.map((r) => ({ ...r, ...pending[r.id] })).sort((a, b) => rank(a) - rank(b) || b.created_at.localeCompare(a.created_at)),
    [saved, pending],
  );
  if (error && !rows) return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  if (!rows) return <div className="p-8 text-slate-400">Loading…</div>;

  const shown = rows.filter((r) => kind === 'all' || r.kind === kind);
  const opened = rows.find((r) => r.id === openId);

  function drag(id: string | null) {
    dragged.current = id;
    setTimeout(() => setDragId(dragged.current));
  }

  /** True once it's saved. A change that fails goes back to how it was. */
  async function save(id: string, { note, ...change }: Change) {
    setPending((p) => ({ ...p, [id]: { ...p[id], ...change, ...(note === undefined ? {} : { admin_note: note }) } }));
    try {
      await updateFeedback(id, { ...change, note });
      setFailure(null);
      reload();
      return true;
    } catch (e) {
      setPending(({ [id]: _, ...rest }) => rest);
      setFailure(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  }

  return (
    <div className="flex h-full flex-col gap-5 p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-9 tracking-tight">Feedback</h1>
          <p className="text-[15px] text-slate-500">Sent from Settings in the app. Drag a card to move it along, or click it to read it all.</p>
        </div>
        <button type="button" onClick={reload} className="h-11 shrink-0 rounded-full border border-slate-200 px-5 text-[15px] font-semibold hover:bg-slate-100">Refresh</button>
      </div>

      <div className="flex">
        <Segmented label="Show" value={kind} onChange={setKind} options={[{ value: 'all', label: 'Everything' }, { value: 'bug', label: 'Bugs' }, { value: 'feedback', label: 'Ideas' }]} />
      </div>

      {(failure ?? error) && !opened && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-[15px] text-red-600">{failure ?? `Couldn't refresh: ${error}`}</p>}

      <div className="-mx-6 flex min-h-0 flex-1 gap-3 overflow-x-auto px-6 pb-2">
        {COLUMNS.map((c) => (
          <Column
            key={c.status}
            {...c}
            rows={shown.filter((r) => r.status === c.status)}
            dragId={dragId}
            isDragging={() => dragged.current !== null}
            onDrag={drag}
            onOpen={setOpenId}
            onDrop={() => {
              const row = rows.find((r) => r.id === dragged.current);
              if (row && row.status !== c.status) save(row.id, { status: c.status });
              drag(null);
            }}
          />
        ))}
      </div>

      {opened && <Detail key={opened.id} row={opened} failure={failure} onSave={(change) => save(opened.id, change)} onClose={close} />}
    </div>
  );
}

function Column({ status, label, dot, empty, rows, dragId, isDragging, onDrag, onOpen, onDrop }: (typeof COLUMNS)[number] & {
  rows: FeedbackRow[];
  dragId: string | null;
  isDragging: () => boolean;
  onDrag: (id: string | null) => void;
  onOpen: (id: string) => void;
  onDrop: () => void;
}) {
  const [over, setOver] = useState(false);
  const [all, setAll] = useState(false);
  const accept = (e: DragEvent) => {
    if (!isDragging()) return;
    e.preventDefault();
    setOver(true);
  };
  const list = all ? rows : rows.slice(0, SHOWN);
  return (
    <section
      aria-label={label}
      data-status={status}
      onDragEnter={accept}
      onDragOver={accept}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onDrop();
      }}
      className={`flex min-w-[210px] flex-1 flex-col rounded-[20px] ${over && dragId ? 'bg-accent-tint ring-2 ring-inset ring-accent' : 'bg-slate-100'}`}
    >
      <h2 className="flex items-center gap-2 px-4 pb-2 pt-3.5 text-[15px] font-semibold">
        <span className={`size-2.5 rounded-full ${dot}`} />
        {label}
        <span className="font-normal tabular-nums text-slate-500">{rows.length}</span>
      </h2>
      <div className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {rows.length === 0 && <p className="px-3 py-8 text-center text-[13px] text-slate-500">{empty}</p>}
        {list.map((r) => <Card key={r.id} row={r} dragging={dragId === r.id} onDrag={onDrag} onOpen={() => onOpen(r.id)} />)}
        {list.length < rows.length && (
          <button type="button" onClick={() => setAll(true)} className="rounded-full py-2 text-[13px] font-semibold text-accent-text hover:bg-slate-200">Show {rows.length - list.length} more</button>
        )}
      </div>
    </section>
  );
}

function Card({ row: r, dragging, onDrag, onOpen }: { row: FeedbackRow; dragging: boolean; onDrag: (id: string | null) => void; onOpen: () => void }) {
  const isBug = r.kind === 'bug';
  return (
    // Not a <button>: Firefox and Safari won't drag one.
    <div
      role="button"
      tabIndex={0}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', '');
        e.dataTransfer.effectAllowed = 'move';
        onDrag(r.id);
      }}
      onDragEnd={() => onDrag(null)}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onOpen();
      }}
      className={`flex shrink-0 cursor-grab flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-left outline-none hover:border-accent focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing ${dragging ? 'opacity-40' : ''}`}
    >
      <span className="flex items-center gap-1.5 text-[13px] font-semibold">
        <span className={isBug ? 'text-red-600' : 'text-accent-text'}>{isBug ? 'Bug' : 'Idea'}</span>
        {r.priority !== 'normal' && (
          <span className={`rounded-full px-2 ${r.priority === 'high' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>{r.priority === 'high' ? 'High' : 'Low'}</span>
        )}
        <span className="ml-auto font-normal tabular-nums text-slate-500">{day(r.created_at)}</span>
      </span>
      <span className="line-clamp-4 whitespace-pre-line break-words text-[15px] leading-5">{r.message}</span>
      <span className="flex items-center gap-1.5 text-[13px] text-slate-500">
        <span className="min-w-0 flex-1 truncate">{sender(r)}</span>
        {r.admin_note && <span>Note</span>}
        {r.screenshot_path && <Icon name="photo" size={15} />}
      </span>
    </div>
  );
}

/** One card in full, with everything dragging does and more. */
function Detail({ row: r, failure, onSave, onClose }: { row: FeedbackRow; failure: string | null; onSave: (change: Change) => Promise<boolean>; onClose: () => void }) {
  const [note, setNote] = useState(r.admin_note ?? '');
  const noteChanged = note !== (r.admin_note ?? '');
  const isBug = r.kind === 'bug';
  const phone = [r.device_model, r.os_version && `iOS ${r.os_version}`, r.app_version && `App ${r.app_version}`].filter(Boolean).join(' · ');
  const leave = useCallback(() => {
    if (!noteChanged || confirm('Close without saving your note?')) onClose();
  }, [noteChanged, onClose]);
  return (
    <SidePanel title={isBug ? 'Bug' : 'Idea'} onClose={leave}>
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-4 pb-12 pt-2">
        {failure && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-[15px] text-red-600">{failure}</p>}
        <div className="flex flex-col gap-3">
          <div>
            <p className="text-[17px] font-semibold">{sender(r)}</p>
            <p className="text-[13px] text-slate-500">{when(r.created_at)}</p>
            {/* Only on bugs: on an idea the phone is noise. */}
            {isBug && phone && <p className="text-[13px] text-slate-500">{phone}</p>}
          </div>
          {/* pre-wrap keeps the paragraphs people wrote. */}
          <p className="whitespace-pre-wrap break-words text-[17px] leading-6">{r.message}</p>
          {r.screenshot_path && <Screenshot path={r.screenshot_path} />}
        </div>

        <Section title="Stage">
          <div role="radiogroup" aria-label="Stage" className="grid grid-cols-2 gap-2">
            {COLUMNS.map((c) => {
              const on = c.status === r.status;
              return (
                <button
                  key={c.status}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => !on && onSave({ status: c.status })}
                  className={`flex min-h-[48px] items-center gap-2 rounded-[14px] border-[1.5px] px-3 text-[15px] font-semibold ${on ? 'border-accent bg-selected' : 'border-transparent bg-slate-100 hover:bg-slate-200'}`}
                >
                  <span className={`size-2.5 rounded-full ${c.dot}`} />
                  {c.label}
                </button>
              );
            })}
          </div>
        </Section>

        <Section title="Priority" note="High goes to the top of its column.">
          <Segmented label="Priority" value={r.priority} onChange={(priority) => priority !== r.priority && onSave({ priority })} options={PRIORITIES} />
        </Section>

        <Section title="Your note">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-label="Your note"
            placeholder="Only you see this"
            className="min-h-[100px] rounded-2xl bg-slate-100 px-4 py-3.5 text-[17px] outline-none placeholder:text-slate-400 focus:ring-[1.5px] focus:ring-accent"
          />
          {noteChanged && <div><Pill onPress={() => onSave({ note })}>Save note</Pill></div>}
        </Section>
      </div>
    </SidePanel>
  );
}

/** The bucket is private (a screenshot can show anything), so this asks for a
    link that lasts an hour. Click it for full size. */
function Screenshot({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    supabase.storage.from('feedback-screenshots').createSignedUrl(path, 60 * 60).then(({ data, error }) => {
      if (!alive) return;
      if (error || !data) setFailed(true);
      else setUrl(data.signedUrl);
    });
    return () => { alive = false; };
  }, [path]);
  if (failed) return <p className="text-[13px] text-slate-500">The screenshot didn't load.</p>;
  if (!url) return <div className="h-40 w-20 animate-pulse rounded-2xl bg-slate-100" />;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="self-start">
      <img src={url} alt="Screenshot sent with this" className="max-h-52 rounded-2xl border border-slate-200 object-contain hover:border-accent" />
    </a>
  );
}
