import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';

// Photos for the collage on the app's first screen. Stored under landing/ in
// the PUBLIC bucket, because that screen renders before anyone signs in — a
// signed URL needs a session and there isn't one yet (migration 0189).
//
// The app ships a bundled set as its floor and treats these as an override, so
// an empty list here isn't a broken landing screen; it's the built-in photos.
const BUCKET = 'exercise-media-public';
const PREFIX = 'landing';

interface PhotoRow {
  id: string;
  storage_path: string;
  sort_order: number;
  enabled: boolean;
}

function publicUrl(path: string): string {
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

export default function LandingPhotos() {
  const [rows, setRows] = useState<PhotoRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function load() {
    const { data, error } = await supabase
      .from('content_landing_photos')
      .select('*')
      .order('sort_order');
    if (error) setErr(error.message);
    else setRows((data ?? []) as PhotoRow[]);
  }

  useEffect(() => {
    load();
  }, []);

  async function upload(files: FileList) {
    setErr(null);
    setBusy(true);
    let next = (rows.at(-1)?.sort_order ?? -1) + 1;
    for (const file of Array.from(files)) {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      // Timestamped so re-uploading a file of the same name can't collide with
      // a cached copy on someone's phone.
      const path = `${PREFIX}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const up = await supabase.storage
        .from(BUCKET)
        .upload(path, file, { upsert: false, contentType: file.type, cacheControl: '3600' });
      if (up.error) {
        setErr(up.error.message);
        break;
      }
      const ins = await supabase
        .from('content_landing_photos')
        .insert({ storage_path: path, sort_order: next++ });
      if (ins.error) {
        setErr(ins.error.message);
        break;
      }
    }
    setBusy(false);
    if (fileInput.current) fileInput.current.value = '';
    load();
  }

  async function remove(row: PhotoRow) {
    if (!confirm('Remove this photo from the landing screen?')) return;
    setBusy(true);
    // Row first: an orphaned file is invisible, where an orphaned row makes the
    // app try to load an image that isn't there.
    await supabase.from('content_landing_photos').delete().eq('id', row.id);
    await supabase.storage.from(BUCKET).remove([row.storage_path]);
    setBusy(false);
    load();
  }

  async function toggle(row: PhotoRow) {
    setBusy(true);
    await supabase
      .from('content_landing_photos')
      .update({ enabled: !row.enabled, updated_at: new Date().toISOString() })
      .eq('id', row.id);
    setBusy(false);
    load();
  }

  async function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= rows.length) return;
    setBusy(true);
    const a = rows[index];
    const b = rows[target];
    await supabase.from('content_landing_photos').update({ sort_order: b.sort_order }).eq('id', a.id);
    await supabase.from('content_landing_photos').update({ sort_order: a.sort_order }).eq('id', b.id);
    setBusy(false);
    load();
  }

  const live = rows.filter((r) => r.enabled).length;

  return (
    <div className="p-6">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Landing photos</h1>
          <p className="max-w-2xl text-sm text-slate-500">
            The collage on the app's first screen. {live} live of {rows.length}. Portrait crops
            (about 3:4, ~800×1100) work best — they're clipped to tall tiles. Changes reach the app
            without a release; it falls back to its built-in photos if this list is empty.
          </p>
        </div>
        <label className="shrink-0 cursor-pointer rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
          {busy ? 'Working…' : 'Upload photos'}
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            disabled={busy}
            onChange={(e) => e.target.files?.length && upload(e.target.files)}
          />
        </label>
      </div>

      {err && <div className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
          No photos yet — the app is showing its built-in set.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {rows.map((row, i) => (
            <div key={row.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="relative aspect-[3/4] bg-slate-100">
                <img
                  src={publicUrl(row.storage_path)}
                  alt=""
                  className={`size-full object-cover ${row.enabled ? '' : 'opacity-35 grayscale'}`}
                />
                {!row.enabled && (
                  <span className="absolute left-2 top-2 rounded bg-slate-900/80 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                    off
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 p-2">
                <button
                  onClick={() => move(i, -1)}
                  disabled={busy || i === 0}
                  className="rounded px-1.5 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                  title="Move earlier"
                >
                  ←
                </button>
                <button
                  onClick={() => move(i, 1)}
                  disabled={busy || i === rows.length - 1}
                  className="rounded px-1.5 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                  title="Move later"
                >
                  →
                </button>
                <button
                  onClick={() => toggle(row)}
                  disabled={busy}
                  className="ml-auto rounded px-1.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  {row.enabled ? 'Hide' : 'Show'}
                </button>
                <button
                  onClick={() => remove(row)}
                  disabled={busy}
                  className="rounded px-1.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
