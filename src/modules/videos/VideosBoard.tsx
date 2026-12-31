import { useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '../../components/appUi';
import { Stepper } from '../programs/dayParts';
import { MUSCLES, asLink, mostSaved } from './series';
import { KINDS, STAGES, addVideos, kindLabel, showDay, thisMonday, toStage, updateVideo, useVideos, useWeeklyGoal, type Kind, type Stage, type Video, type VideoChange } from './data';

/** Where you were, for when you come back from a video. */
const place: { kind: Kind | null; stage: Stage | null } = { kind: null, stage: null };
/** A long column starts with this many cards. */
const SHOWN = 20;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Every video from idea to posted. A board on a computer; on a phone, one stage at a time. */
export default function VideosBoard() {
  const { videos, setVideos, error, reload } = useVideos();
  const nav = useNavigate();
  const [kind, setKind] = useState(place.kind);
  const [picked, setPicked] = useState(place.stage);
  // As on Feedback: the ref is right at once, the state only draws it.
  const dragged = useRef<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  Object.assign(place, { kind, stage: picked });

  const shown = useMemo(() => videos?.filter((v) => !kind || v.kind === kind) ?? [], [videos, kind]);
  if (!videos) return error ? <div className="p-8 text-red-600">Failed to load: {error}</div> : <div className="p-8 text-slate-400">Loading…</div>;

  const inStage = (s: Stage) => {
    const rows = shown.filter((v) => v.stage === s);
    return s === 'posted' ? rows.sort((a, b) => (b.posted_on ?? '').localeCompare(a.posted_on ?? '')) : rows;
  };
  // On a phone you're likely at the gym, so it opens on what to film.
  const stage = picked ?? (videos.some((v) => v.stage === 'film') ? 'film' : 'idea');

  function drag(id: string | null) {
    dragged.current = id;
    setTimeout(() => setDragId(dragged.current));
  }

  async function move(to: Stage) {
    const video = videos!.find((v) => v.id === dragged.current);
    drag(null);
    if (!video || video.stage === to) return;
    const change = toStage(video, to);
    setVideos((all) => all!.map((v) => (v.id === video.id ? { ...v, ...change } : v)));
    try {
      await updateVideo(video.id, change);
      setFailure(null);
    } catch (e) {
      setFailure(`Couldn't move it: ${message(e)}`);
      reload();
    }
  }

  async function add(video: VideoChange & { title: string }) {
    try {
      const [added] = await addVideos([video]);
      setVideos((all) => [added, ...all!]);
      setPicked('idea');
      setFailure(null);
      return true;
    } catch (e) {
      setFailure(`Couldn't add it: ${message(e)}`);
      return false;
    }
  }

  return (
    <div className="flex flex-col gap-5 p-4 pb-16 md:h-full md:p-6 md:pb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold leading-9 tracking-tight">Videos</h1>
          <p className="text-[15px] text-slate-500">Plan what to film, then move each one along until it's posted.</p>
        </div>
        <Link to="/videos/filming" className="flex h-11 shrink-0 items-center gap-2 rounded-full border border-slate-200 px-5 text-[15px] font-semibold hover:bg-slate-100">
          <Icon name="dumbbell" size={18} />
          Exercises to film
        </Link>
      </div>

      <Week videos={videos} />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        {kind !== 'saved' && <NewIdea onAdd={(title) => add({ title, kind: kind ?? 'problem' })} />}
        <div role="group" aria-label="Show only" className="flex flex-wrap gap-1.5">
          {[{ value: null, label: 'All' }, ...KINDS].map((k) => (
            <button
              key={k.label}
              type="button"
              aria-pressed={kind === k.value}
              onClick={() => setKind(k.value)}
              className={`h-9 rounded-full border-[1.5px] px-4 text-[15px] ${kind === k.value ? 'border-accent bg-selected font-semibold' : 'border-transparent bg-slate-100 hover:bg-slate-200'}`}
            >
              {k.label}
            </button>
          ))}
        </div>
      </div>

      {kind === 'saved' && <NewMostSaved onAdd={add} />}

      {(failure ?? error) && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-[15px] text-red-600">{failure ?? `Couldn't refresh: ${error}`}</p>}

      <div role="group" aria-label="Stage" className="-mx-4 flex shrink-0 gap-1.5 overflow-x-auto px-4 md:hidden">
        {STAGES.map((s) => (
          <button
            key={s.value}
            type="button"
            aria-pressed={stage === s.value}
            onClick={() => setPicked(s.value)}
            className={`flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-[15px] font-semibold ${stage === s.value ? 'bg-slate-900 text-white' : 'bg-slate-100'}`}
          >
            {s.label}
            <span className="font-normal tabular-nums opacity-70">{inStage(s.value).length}</span>
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 gap-3 pb-2 md:-mx-6 md:min-h-[360px] md:overflow-x-auto md:px-6">
        {STAGES.map((s) => (
          <Column
            key={s.value}
            {...s}
            onPhone={stage === s.value}
            rows={inStage(s.value)}
            dragId={dragId}
            isDragging={() => dragged.current !== null}
            onDrag={drag}
            onOpen={(id) => nav(`/videos/${id}`)}
            onDrop={() => move(s.value)}
          />
        ))}
      </div>
    </div>
  );
}

/** How the week is going against the goal. */
function Week({ videos }: { videos: Video[] }) {
  const { goal, change, error } = useWeeklyGoal();
  const monday = thisMonday();
  const posted = videos.filter((v) => v.stage === 'posted' && v.posted_on && v.posted_on >= monday).length;
  const ready = videos.filter((v) => v.stage === 'ready').length;
  if (goal === null) return <div className="h-[84px] shrink-0 rounded-[20px] bg-slate-100" />;
  const left = Math.max(0, goal - posted);
  const next =
    left === 0 ? 'That’s your goal for the week.'
    : ready >= left ? `${ready} ready to post, so you’re covered.`
    : `${ready ? `${ready} ready. ` : ''}Finish ${left - ready} more to reach your goal.`;
  return (
    <section aria-label="This week" className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-3 rounded-[20px] bg-slate-100 px-4 py-4">
      <div className="min-w-[200px] flex-1">
        <p className="text-[17px] font-semibold">{posted} of {goal} posted this week</p>
        <p className="text-[15px] text-slate-500">{next}</p>
        {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
      </div>
      <div aria-hidden className="flex gap-1.5">
        {Array.from({ length: goal }, (_, i) => (
          <span key={i} className={`h-2.5 rounded-full ${goal > 7 ? 'w-2.5' : 'w-7'} ${i < posted ? 'bg-emerald-600' : i < posted + ready ? 'bg-accent' : 'bg-slate-300'}`} />
        ))}
      </div>
      <span className="flex items-center gap-2 text-[15px] text-slate-500">
        Goal
        <Stepper label="videos a week" value={goal} min={1} max={21} onChange={change} />
      </span>
    </section>
  );
}

function NewIdea({ onAdd }: { onAdd: (title: string) => Promise<boolean> }) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    if (await onAdd(title.trim())) setTitle('');
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className="flex h-[52px] flex-1 items-center gap-2 rounded-2xl bg-slate-100 pl-4 pr-1.5 focus-within:ring-[1.5px] focus-within:ring-accent">
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        aria-label="New idea"
        placeholder="Got an idea? Type it here"
        className="min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-slate-400"
      />
      <button type="submit" disabled={!title.trim() || busy} className="h-10 rounded-full bg-slate-900 px-5 text-[15px] font-semibold text-white hover:bg-slate-700 disabled:bg-slate-200 disabled:text-slate-400">Add</button>
    </form>
  );
}

const field = 'h-[52px] w-full rounded-2xl bg-white px-4 text-[17px] outline-none placeholder:text-slate-400 focus:ring-[1.5px] focus:ring-accent';

/** The "Most saved" series: four answers, and the video comes with its script. */
function NewMostSaved({ onAdd }: { onAdd: (video: ReturnType<typeof mostSaved>) => Promise<boolean> }) {
  const [exercise, setExercise] = useState('');
  const [saves, setSaves] = useState<number | null>(null);
  const [muscle, setMuscle] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const badLink = !!link.trim() && !asLink(link);
  const ready = !!exercise.trim() && !!saves && !!muscle && !badLink;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    if (await onAdd(mostSaved({ exercise: exercise.trim(), saves: saves!, muscle, link }))) {
      setExercise('');
      setSaves(null);
      setMuscle('');
      setLink('');
    }
    setBusy(false);
  }
  return (
    <form onSubmit={submit} aria-label="New most-saved video" className="flex shrink-0 flex-col gap-3 rounded-[20px] bg-slate-100 p-4">
      <div>
        <h2 className="text-[17px] font-semibold">Found a video lots of people saved?</h2>
        <p className="text-[15px] text-slate-500">Fill this in and the script is written for you. TikTok shows how many saves a video has.</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <input value={exercise} onChange={(e) => setExercise(e.target.value)} aria-label="Exercise" placeholder="Exercise" className={field} />
        <input
          value={saves === null ? '' : saves.toLocaleString('en-US')}
          onChange={(e) => setSaves(Number(e.target.value.replace(/\D/g, '').slice(0, 9)) || null)}
          inputMode="numeric"
          aria-label="How many saves"
          placeholder="Saves, like 50,000"
          className={`${field} tabular-nums`}
        />
        <select value={muscle} onChange={(e) => setMuscle(e.target.value)} aria-label="Muscle" className={`${field} border-r-[14px] border-transparent ${muscle ? '' : 'text-slate-400'}`}>
          <option value="" disabled>Muscle</option>
          {MUSCLES.map((m) => <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>)}
        </select>
        <input value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" autoCapitalize="none" aria-label="Link to their video" aria-invalid={badLink} placeholder="Link to their video" className={field} />
      </div>
      {badLink && <p role="alert" className="text-[13px] text-red-600">That link doesn’t look right. Copy it again from the video’s Share button, or leave it empty.</p>}
      <button type="submit" disabled={!ready || busy} className="h-11 self-start rounded-full bg-slate-900 px-6 text-[15px] font-semibold text-white hover:bg-slate-700 disabled:bg-slate-200 disabled:text-slate-400">Add with the script</button>
    </form>
  );
}

function Column({ value, label, dot, empty, onPhone, rows, dragId, isDragging, onDrag, onOpen, onDrop }: (typeof STAGES)[number] & {
  onPhone: boolean;
  rows: Video[];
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
      data-stage={value}
      onDragEnter={accept}
      onDragOver={accept}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onDrop();
      }}
      className={`${onPhone ? 'flex' : 'hidden'} min-w-0 flex-1 flex-col rounded-[20px] md:flex md:min-w-[210px] ${over && dragId ? 'bg-accent-tint ring-2 ring-inset ring-accent' : 'bg-slate-100'}`}
    >
      <h2 className="flex items-center gap-2 px-4 pb-2 pt-3.5 text-[15px] font-semibold">
        <span className={`size-2.5 rounded-full ${dot}`} />
        {label}
        <span className="font-normal tabular-nums text-slate-500">{rows.length}</span>
      </h2>
      <div className="flex min-h-24 flex-1 flex-col gap-2 px-2 pb-2 md:overflow-y-auto">
        {rows.length === 0 && <p className="px-3 py-8 text-center text-[13px] text-slate-500">{empty}</p>}
        {list.map((v) => <Card key={v.id} video={v} dragging={dragId === v.id} onDrag={onDrag} onOpen={() => onOpen(v.id)} />)}
        {list.length < rows.length && (
          <button type="button" onClick={() => setAll(true)} className="rounded-full py-2 text-[13px] font-semibold text-accent-text hover:bg-slate-200">Show {rows.length - list.length} more</button>
        )}
      </div>
    </section>
  );
}

function Card({ video: v, dragging, onDrag, onOpen }: { video: Video; dragging: boolean; onDrag: (id: string | null) => void; onOpen: () => void }) {
  const shot = v.shots.filter((s) => s.done).length;
  const foot =
    v.stage === 'posted' ? [v.posted_on && showDay(v.posted_on), v.views !== null ? `${v.views.toLocaleString()} views` : 'Add the results']
    : [v.stage === 'film' && v.shots.length > 0 && `${shot} of ${v.shots.length} shots`, v.post_on && `Post ${showDay(v.post_on)}`];
  const words = foot.filter(Boolean).join(' · ');
  return (
    // Not a <button>: Firefox and Safari won't drag one.
    <div
      role="button"
      tabIndex={0}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', '');
        e.dataTransfer.effectAllowed = 'move';
        onDrag(v.id);
      }}
      onDragEnd={() => onDrag(null)}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onOpen();
      }}
      className={`flex shrink-0 cursor-grab flex-col gap-1 rounded-2xl border border-slate-200 bg-white p-3 text-left outline-none hover:border-accent focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing ${dragging ? 'opacity-40' : ''}`}
    >
      <span className="text-[13px] font-semibold text-accent-text">{kindLabel(v.kind)}</span>
      <span className="break-words text-[15px] font-semibold leading-5">{v.title}</span>
      {v.hook && <span className="line-clamp-2 text-[13px] leading-[18px] text-slate-500">“{v.hook}”</span>}
      {words && <span className="pt-1 text-[13px] tabular-nums text-slate-500">{words}</span>}
    </div>
  );
}
