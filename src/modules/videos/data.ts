import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';

// The videos Jason posts about Slots (marketing_videos, 0223): admins only,
// and nothing here reaches the app.

export type Stage = 'idea' | 'film' | 'edit' | 'ready' | 'posted';
export type Kind = 'problem' | 'moment' | 'tip' | 'building' | 'saved';
export type Shot = { text: string; done: boolean };

export interface Video {
  id: string;
  title: string;
  kind: Kind;
  stage: Stage;
  hook: string;
  points: string;
  shots: Shot[];
  screen_text: string;
  caption: string;
  edits_done: string[];
  exercise_id: string | null;
  /** The video being tried, in the "Most saved" series. */
  source_url: string;
  post_on: string | null;
  posted_on: string | null;
  posted_to: string[];
  views: number | null;
  saves: number | null;
  follows: number | null;
  learned: string;
  sort_order: number;
  created_at: string;
}
export type VideoChange = Partial<Omit<Video, 'id' | 'created_at'>>;

/** `next` is the button that moves a video on from this stage. */
export const STAGES: { value: Stage; label: string; dot: string; empty: string; next?: string }[] = [
  { value: 'idea', label: 'Ideas', dot: 'bg-accent', empty: 'Type an idea above', next: 'Plan to film' },
  { value: 'film', label: 'To film', dot: 'bg-amber-500', empty: 'Drag here what you want to film next', next: 'Filmed it' },
  { value: 'edit', label: 'To edit', dot: 'bg-red-500', empty: 'Filmed, and needs editing', next: 'Edited it' },
  { value: 'ready', label: 'Ready', dot: 'bg-emerald-600', empty: 'Finished, waiting to be posted', next: 'Posted it' },
  { value: 'posted', label: 'Posted', dot: 'bg-slate-400', empty: 'Nothing posted yet' },
];
export const stageAfter = (s: Stage) => STAGES[STAGES.findIndex((x) => x.value === s) + 1]?.value;

export const KINDS: { value: Kind; label: string; detail: string }[] = [
  { value: 'problem', label: 'The problem', detail: 'Something people who lift will recognize' },
  { value: 'moment', label: 'The app', detail: 'Slots fixing something at the gym' },
  { value: 'tip', label: 'Exercise tip', detail: 'One exercise, one useful cue' },
  { value: 'building', label: 'Building it', detail: 'You, making the app' },
  { value: 'saved', label: 'Most saved', detail: 'You trying an exercise lots of people saved' },
];
export const kindLabel = (k: Kind) => KINDS.find((x) => x.value === k)!.label;

export const EDITS = [
  { key: 'start', label: 'Starts on the action', detail: 'Cut the walk-up and the "hey guys"' },
  { key: 'pauses', label: 'Pauses cut out', detail: 'Every breath and "um" between sentences' },
  { key: 'hook', label: 'First line on screen', detail: 'Big words, there from the first second' },
  { key: 'captions', label: 'Captions on', detail: 'Many people watch with the sound off' },
  { key: 'edges', label: 'Words clear of the edges', detail: 'The buttons cover the bottom and the right side' },
  { key: 'short', label: 'As short as it can be', detail: '15 to 30 seconds is a good place to start' },
  { key: 'ending', label: 'Ends with one thing to do', detail: 'Follow, save it, or try it' },
  { key: 'muted', label: 'Watched once with no sound', detail: 'It should still make sense' },
] as const;

export const PLACES = [
  { value: 'instagram', label: 'Instagram' },
  { value: 'tiktok', label: 'TikTok' },
  { value: 'youtube', label: 'YouTube' },
];

/** A day as the database keeps it, by this computer's clock. */
export const isoDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const showDay = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
export function thisMonday() {
  const d = new Date();
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return isoDay(d);
}

/** Posting stamps today; moving back off Posted takes the date away. */
export const toStage = (v: Video, stage: Stage): VideoChange => ({
  stage,
  posted_on: stage === 'posted' ? (v.posted_on ?? isoDay()) : null,
});

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function updateVideo(id: string, change: VideoChange) {
  // Asking for the row back turns "nothing was allowed to change" into an error.
  const { data, error } = await supabase.from('marketing_videos').update(change).eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error('This video no longer exists.');
}
export async function addVideos(rows: (VideoChange & { title: string })[]): Promise<Video[]> {
  const { data, error } = await supabase.from('marketing_videos').insert(rows).select('*');
  if (error) throw new Error(error.message);
  return (data ?? []) as Video[];
}

export function useVideos() {
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    const { data, error } = await supabase.from('marketing_videos').select('*').order('sort_order').order('created_at', { ascending: false });
    setError(error?.message ?? null);
    if (data) setVideos(data as Video[]);
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return { videos, setVideos, error, reload };
}

export function useWeeklyGoal() {
  const [goal, setGoal] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    supabase.from('marketing_settings').select('videos_per_week').maybeSingle().then(({ data }) => setGoal(data?.videos_per_week ?? 3));
  }, []);
  const change = (n: number) => {
    setGoal(n);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const { error } = await supabase.from('marketing_settings').update({ videos_per_week: n }).eq('id', true);
      setError(error ? `Couldn't save your goal: ${error.message}` : null);
    }, 400);
  };
  return { goal, change, error };
}

/**
 * One video, saved as it's typed: shots get ticked at the gym, where nobody
 * remembers a Save button. Only the fields that changed are sent, so the phone
 * and the computer don't undo each other. What fails to save is kept and sent
 * with the next try.
 */
export function useVideo(id: string) {
  const [video, setVideo] = useState<Video | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<'saved' | 'saving' | 'failed'>('saved');
  const waiting = useRef<VideoChange>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const running = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    let live = true;
    supabase.from('marketing_videos').select('*').eq('id', id).maybeSingle().then(({ data, error }) => {
      if (!live) return;
      setError(error?.message ?? null);
      setVideo((data as Video) ?? null);
    });
    return () => { live = false; };
  }, [id]);

  /** True once everything is saved. */
  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    if (running.current) await running.current;
    const change = waiting.current;
    if (Object.keys(change).length === 0) return true;
    waiting.current = {};
    setStatus('saving');
    running.current = updateVideo(id, change).then(
      () => {
        setError(null);
        setStatus(Object.keys(waiting.current).length ? 'saving' : 'saved');
        return true;
      },
      (e) => {
        waiting.current = { ...change, ...waiting.current };
        setError(message(e));
        setStatus('failed');
        return false;
      },
    );
    const ok = await running.current;
    running.current = null;
    return ok;
  }, [id]);

  const put = useCallback((change: VideoChange) => {
    setVideo((v) => (v ? { ...v, ...change } : v));
    const send = { ...change };
    // A video needs a title, so an empty one waits until there are words in it.
    if (send.title !== undefined && !send.title.trim()) {
      delete send.title;
      delete waiting.current.title;
    }
    if (Object.keys(send).length === 0) return;
    waiting.current = { ...waiting.current, ...send };
    setStatus('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  }, [flush]);

  // Leaving another way than ‹ still saves; closing the tab too soon asks first.
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => {
      if (Object.keys(waiting.current).length || running.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', ask);
    return () => {
      window.removeEventListener('beforeunload', ask);
      flush();
    };
  }, [flush]);

  return { video, put, flush, status, error };
}
