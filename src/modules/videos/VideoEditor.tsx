import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Icon, Row, RowGroup, Section, SelectRow, SheetBar, TextRow } from '../../components/appUi';
import { supabase } from '../../lib/supabase';
import { asLink } from './series';
import { EDITS, KINDS, PLACES, STAGES, isoDay, stageAfter, toStage, useVideo, type Shot, type Stage, type Video, type VideoChange } from './data';

const box = 'w-full resize-none rounded-2xl bg-slate-100 px-4 py-3.5 text-[17px] leading-6 outline-none placeholder:text-slate-400 focus:ring-[1.5px] focus:ring-accent';

/** One video's plan. It saves as you go. */
export default function VideoEditor() {
  const { id } = useParams();
  return <Editor key={id} id={id!} />;
}

function Editor({ id }: { id: string }) {
  const nav = useNavigate();
  const { video: v, put, flush, status, error } = useVideo(id);
  if (v === undefined) return <div className="p-8 text-slate-400">Loading…</div>;
  if (v === null) return <div className="p-8 text-slate-500">{error ? `Failed to load: ${error}` : 'This video doesn’t exist any more.'}</div>;

  async function leave() {
    if ((await flush()) || confirm('Your last changes didn’t save. Leave anyway?')) nav('/videos');
  }
  async function remove() {
    if (!confirm(`Delete “${v!.title}”? This can’t be undone.`)) return;
    await flush();
    const { error } = await supabase.from('marketing_videos').delete().eq('id', id);
    if (error) alert(`Couldn’t delete it: ${error.message}`);
    else nav('/videos');
  }

  const stage = STAGES.find((s) => s.value === v.stage)!;
  const after = stageAfter(v.stage);
  return (
    <div className="flex h-full flex-col">
      <SheetBar title="Video" closeIcon="back" onClose={leave} />
      <div className="flex-1 overflow-y-auto px-4 pb-16 pt-2">
        <div className="mx-auto flex max-w-xl flex-col gap-6">
          <div className="flex flex-col gap-2">
            <Words value={v.title} onChange={(title) => put({ title: title.replace(/\n/g, ' ') })} label="Title" placeholder="Give it a title" className="w-full resize-none bg-transparent text-[24px] font-bold leading-8 outline-none placeholder:text-slate-400" />
            <p role="status" className={`text-[13px] ${status === 'failed' ? 'text-red-600' : 'text-slate-500'}`}>
              {!v.title.trim() ? 'It needs a title.' : status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saves as you go' : `Couldn’t save: ${error}`}
              {status === 'failed' && <button type="button" onClick={flush} className="ml-2 font-semibold underline">Try again</button>}
            </p>
            {stage.next && after && (
              <button type="button" onClick={() => put(toStage(v, after))} className="mt-1 flex h-[52px] items-center justify-center gap-2 rounded-full bg-slate-900 text-[17px] font-semibold text-white hover:bg-slate-700">
                <Icon name="check" size={18} width={2.5} />
                {stage.next}
              </button>
            )}
          </div>

          <RowGroup>
            <SelectRow title="Stage" value={v.stage} options={STAGES} onChange={(s) => put(toStage(v, s as Stage))} />
            <SelectRow title="Kind" value={v.kind} options={KINDS} onChange={(kind) => put({ kind: kind as Video['kind'] })} />
            {v.stage === 'posted' ? (
              <DateRow title="Posted" value={v.posted_on} onChange={(posted_on) => put({ posted_on: posted_on ?? isoDay() })} />
            ) : (
              <DateRow title="Plan to post" value={v.post_on} onChange={(post_on) => put({ post_on })} clearable />
            )}
          </RowGroup>

          {v.stage === 'posted' && <Results video={v} put={put} />}

          {v.kind === 'saved' && <TheirVideo url={v.source_url} onChange={(source_url) => put({ source_url })} />}

          <Section title="First line" note="The first thing people hear. Say it in the first two seconds.">
            <Words value={v.hook} onChange={(hook) => put({ hook })} label="First line" placeholder="It’s Monday. Every bench is taken. Now what?" className={`${box} font-semibold`} />
          </Section>

          <Section title="What to say" note="One point on each line. Say it your own way, don’t read it out.">
            <Words value={v.points} onChange={(points) => put({ points })} label="What to say" placeholder="3 or 4 short points" className={box} rows={3} />
          </Section>

          <Shots shots={v.shots} onChange={(shots) => put({ shots })} />

          <Section title="Words on screen" note="Big and short, so it works with the sound off.">
            <Words value={v.screen_text} onChange={(screen_text) => put({ screen_text })} label="Words on screen" placeholder="Bench taken? Train chest anyway." className={box} />
          </Section>

          <Section title="Caption">
            <Words value={v.caption} onChange={(caption) => put({ caption })} label="Caption" placeholder="What goes under the video" className={box} rows={3} />
            {v.caption.trim() && <Copy text={v.caption} />}
          </Section>

          <Section title={`Editing checklist (${EDITS.filter((e) => v.edits_done.includes(e.key)).length} of ${EDITS.length})`}>
            <RowGroup>
              {EDITS.map((e) => {
                const on = v.edits_done.includes(e.key);
                return <CheckRow key={e.key} title={e.label} detail={e.detail} on={on} onPress={() => put({ edits_done: on ? v.edits_done.filter((k) => k !== e.key) : [...v.edits_done, e.key] })} />;
              })}
            </RowGroup>
          </Section>

          <RowGroup><Row title="Delete video" destructive chevron={false} onPress={remove} /></RowGroup>
        </div>
      </div>
    </div>
  );
}

/** A box that grows with what's in it. */
function Words({ value, onChange, label, placeholder, className, rows = 1 }: { value: string; onChange: (v: string) => void; label: string; placeholder: string; className: string; rows?: number }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const fit = () => {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [value]);
  return <textarea ref={ref} rows={rows} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} placeholder={placeholder} className={className} />;
}

function DateRow({ title, value, onChange, clearable }: { title: string; value: string | null; onChange: (v: string | null) => void; clearable?: boolean }) {
  return (
    <div className="flex min-h-[52px] items-center gap-2 px-4">
      <span className="flex-1 text-[17px]">{title}</span>
      <input type="date" aria-label={title} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} className="bg-transparent text-right text-[17px] text-slate-500 outline-none focus:text-accent-text" />
      {clearable && value && (
        <button type="button" aria-label="Clear the date" onClick={() => onChange(null)} className="grid size-9 place-items-center rounded-full text-slate-500 hover:bg-slate-200">
          <Icon name="close" size={14} width={2.5} />
        </button>
      )}
    </div>
  );
}

function CheckRow({ title, detail, on, onPress }: { title: string; detail?: string; on: boolean; onPress: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={onPress} className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-200/60">
      <span className={`grid size-7 shrink-0 place-items-center rounded-full ${on ? 'bg-accent text-ink' : 'border-2 border-slate-300 bg-white'}`}>{on && <Icon name="check" size={15} width={3} />}</span>
      <span className="min-w-0 flex-1">
        <span className={`block break-words text-[17px] leading-[23px] ${on ? 'text-slate-500' : ''}`}>{title}</span>
        {detail && <span className="block text-[13px] leading-[18px] text-slate-500">{detail}</span>}
      </span>
    </button>
  );
}

function TheirVideo({ url, onChange }: { url: string; onChange: (url: string) => void }) {
  const link = asLink(url);
  return (
    <Section title="Their video" note="Use TikTok’s Stitch if it’s on for that video. If it isn’t, ask before you use their clip. Put their @name in your caption.">
      <RowGroup>
        <TextRow label="Link" value={url} placeholder="Paste the link" onChange={onChange} />
      </RowGroup>
      {link && <a href={link} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center self-start rounded-full border border-slate-200 px-5 text-[15px] font-semibold hover:bg-slate-100">Open their video</a>}
    </Section>
  );
}

function Shots({ shots, onChange }: { shots: Shot[]; onChange: (s: Shot[]) => void }) {
  const [text, setText] = useState('');
  const done = shots.filter((s) => s.done).length;
  return (
    <Section title={shots.length ? `Shots (${done} of ${shots.length} filmed)` : 'Shots'} note="Tick them off at the gym. Film each one a little longer than you think you need.">
      <RowGroup>
        {shots.map((s, i) => (
          <div key={i} className="flex items-center pr-2">
            <CheckRow title={s.text} on={s.done} onPress={() => onChange(shots.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))} />
            <button type="button" aria-label={`Remove “${s.text}”`} onClick={() => onChange(shots.filter((_, j) => j !== i))} className="grid size-11 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-200 hover:text-ink">
              <Icon name="close" size={14} width={2.5} />
            </button>
          </div>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            onChange([...shots, { text: text.trim(), done: false }]);
            setText('');
          }}
          className="flex items-center pr-2"
        >
          <div className="min-w-0 flex-1"><TextRow label="Add a shot" value={text} placeholder="Add a shot" onChange={setText} /></div>
          {text.trim() && <button type="submit" className="h-9 rounded-full bg-slate-900 px-4 text-[15px] font-semibold text-white">Add</button>}
        </form>
      </RowGroup>
    </Section>
  );
}

function Copy({ text }: { text: string }) {
  const [said, setSaid] = useState<string | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setSaid('Copied');
    } catch {
      setSaid('Couldn’t copy');
    }
    setTimeout(() => setSaid(null), 2000);
  }
  return <button type="button" onClick={copy} className="h-11 self-start rounded-full border border-slate-200 px-5 text-[15px] font-semibold hover:bg-slate-100">{said ?? 'Copy caption'}</button>;
}

function Results({ video: v, put }: { video: Video; put: (c: VideoChange) => void }) {
  return (
    <Section title="How it did" note="Give it a few days, then type in the totals from everywhere you posted it.">
      <div role="group" aria-label="Posted to" className="flex flex-wrap gap-1.5">
        {PLACES.map((p) => {
          const on = v.posted_to.includes(p.value);
          return (
            <button
              key={p.value}
              type="button"
              aria-pressed={on}
              onClick={() => put({ posted_to: on ? v.posted_to.filter((x) => x !== p.value) : [...v.posted_to, p.value] })}
              className={`h-11 rounded-full border-[1.5px] px-4 text-[15px] ${on ? 'border-accent bg-selected font-semibold' : 'border-transparent bg-slate-100 hover:bg-slate-200'}`}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <RowGroup>
        <NumberRow title="Views" value={v.views} onChange={(views) => put({ views })} />
        <NumberRow title="Saves" value={v.saves} onChange={(saves) => put({ saves })} />
        <NumberRow title="New follows" value={v.follows} onChange={(follows) => put({ follows })} />
      </RowGroup>
      <Words value={v.learned} onChange={(learned) => put({ learned })} label="What you learned" placeholder="What worked? What would you change?" className={box} rows={2} />
    </Section>
  );
}

function NumberRow({ title, value, onChange }: { title: string; value: number | null; onChange: (n: number | null) => void }) {
  return (
    <label className="flex min-h-[52px] items-center gap-3 px-4">
      <span className="flex-1 text-[17px]">{title}</span>
      <input
        inputMode="numeric"
        value={value === null ? '' : value.toLocaleString('en-US')}
        placeholder="–"
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '').slice(0, 9);
          onChange(digits ? Number(digits) : null);
        }}
        className="w-32 bg-transparent py-3 text-right text-[17px] tabular-nums outline-none placeholder:text-slate-400"
      />
    </label>
  );
}
