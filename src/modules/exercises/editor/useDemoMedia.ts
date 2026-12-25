import { useEffect, useState } from 'react';
import { v5 as uuidv5 } from 'uuid';
import { supabase } from '../../../lib/supabase';

// Official demo media for a default exercise: one video + its poster, stored in
// the default/ prefix of the exercise-media bucket and catalogued in
// default_exercise_media (world-readable; admin-write via 0114). Keyed by the
// exercise's deterministic id, so it matches the user's local copy on sync.
//
// Nothing here is written until the editor's Save, like the app: a chosen file
// is only previewed, and ✕ leaves the page without touching what's live.
const NS = '9e1b7c42-1f3a-4d58-9a2e-6c0b5d8f44a1'; // == SeedID namespace
const BUCKET = 'exercise-media';

interface MediaRow {
  id: string;
  exercise_id: string;
  storage_path: string | null;
  poster_path: string | null;
  type_raw: string;
  sort_order: number;
}
type Picked = { file: File; url: string };

async function signed(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

export function useDemoMedia(exerciseId: string | null) {
  const [row, setRow] = useState<MediaRow | null>(null);
  const [saved, setSaved] = useState<{ video: string | null; poster: string | null }>({ video: null, poster: null });
  const [video, setVideo] = useState<Picked | null>(null);
  const [poster, setPoster] = useState<Picked | null>(null);
  const [videoGone, setVideoGone] = useState(false);
  const [posterGone, setPosterGone] = useState(false);
  const [loading, setLoading] = useState(!!exerciseId);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!exerciseId) return;
    let live = true;
    (async () => {
      const { data, error } = await supabase
        .from('default_exercise_media')
        .select('*')
        .eq('exercise_id', exerciseId)
        .order('sort_order')
        .limit(1);
      const r = (data?.[0] as MediaRow) ?? null;
      const urls = { video: await signed(r?.storage_path), poster: await signed(r?.poster_path) };
      if (!live) return;
      setRow(r);
      setSaved(urls);
      setLoadError(error?.message ?? null);
      setLoading(false);
    })();
    return () => {
      live = false;
    };
  }, [exerciseId]);

  async function upload(kind: 'video' | 'poster', id: string, file: File): Promise<string> {
    const ext = (file.name.split('.').pop() || (kind === 'video' ? 'mp4' : 'jpg')).toLowerCase();
    const path = kind === 'video' ? `default/${id}.${ext}` : `default/${id}-poster.${ext}`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: true, contentType: file.type });
    if (error) throw new Error(error.message);
    return path;
  }

  /** Writes what changed. Called by Save, once the exercise itself is saved. */
  async function apply(id: string) {
    if (!video && !poster && !videoGone && !posterGone) return;
    const storage_path = video ? await upload('video', id, video.file) : videoGone ? null : row?.storage_path ?? null;
    const poster_path = poster ? await upload('poster', id, poster.file) : posterGone ? null : row?.poster_path ?? null;
    const table = supabase.from('default_exercise_media');
    if (storage_path || poster_path) {
      const record: MediaRow = {
        id: row?.id ?? uuidv5(id, NS),
        exercise_id: id,
        type_raw: 'video',
        sort_order: 0,
        storage_path,
        poster_path,
      };
      const { error } = await table.upsert(record);
      if (error) throw new Error(error.message);
    } else if (row) {
      const { error } = await table.delete().eq('id', row.id);
      if (error) throw new Error(error.message);
    }
    // Old files last: the row no longer points at them, so nobody's app does.
    const old = [row?.storage_path, row?.poster_path].filter((p): p is string => !!p && p !== storage_path && p !== poster_path);
    if (old.length) await supabase.storage.from(BUCKET).remove(old);
  }

  return {
    loading,
    loadError,
    videoUrl: video?.url ?? (videoGone ? null : saved.video),
    posterUrl: poster?.url ?? (posterGone ? null : saved.poster),
    pickVideo: (file: File) => setVideo({ file, url: URL.createObjectURL(file) }),
    pickPoster: (file: File) => setPoster({ file, url: URL.createObjectURL(file) }),
    /** A thumbnail is a still of its video, so it goes too. */
    removeVideo: () => {
      setVideo(null);
      setPoster(null);
      setVideoGone(true);
      setPosterGone(true);
    },
    removePoster: () => {
      setPoster(null);
      setPosterGone(true);
    },
    apply,
  };
}

export type DemoMedia = ReturnType<typeof useDemoMedia>;
