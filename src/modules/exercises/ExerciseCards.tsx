import { useState } from 'react';
import type { Catalog, ContentExercise } from '../../lib/content';
import { ExerciseRow } from './ExerciseTree';
import { usePosters } from './usePosters';

const SHOWN = 8;

/** The exercises in a muscle, collection or variation. Click one to edit it. */
export function ExerciseCards({ exercises, catalog, onOpen }: { exercises: ContentExercise[]; catalog: Catalog; onOpen: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const posters = usePosters();
  if (!exercises.length) return <p className="rounded-[20px] bg-slate-100 px-4 py-8 text-center text-[15px] text-slate-500">None yet. You choose this on each exercise.</p>;
  const sorted = [...exercises].sort((a, b) => a.name.localeCompare(b.name));
  const list = all ? sorted : sorted.slice(0, SHOWN);
  return (
    <div className="overflow-hidden rounded-[20px] border border-slate-200 bg-white py-1.5">
      {list.map((e) => <ExerciseRow key={e.id} e={e} catalog={catalog} poster={posters.get(e.id)} onOpen={onOpen} />)}
      {list.length < sorted.length && (
        <button type="button" onClick={() => setAll(true)} className="w-full px-4 py-2.5 text-left text-[15px] font-semibold text-accent-text hover:bg-slate-50">Show {sorted.length - list.length} more</button>
      )}
    </div>
  );
}
