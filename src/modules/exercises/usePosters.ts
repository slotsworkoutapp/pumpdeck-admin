import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

/** Signed thumbnail URLs keyed by exercise id. */
export function usePosters(): Map<string, string> {
  const [posters, setPosters] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('default_exercise_media').select('exercise_id, poster_path');
      const withPoster = (data ?? []).filter((d) => d.poster_path) as { exercise_id: string; poster_path: string }[];
      if (!withPoster.length) return;
      const { data: signed } = await supabase.storage
        .from('exercise-media')
        .createSignedUrls(withPoster.map((d) => d.poster_path), 3600);
      const m = new Map<string, string>();
      (signed ?? []).forEach((s, i) => {
        if (s.signedUrl) m.set(withPoster[i].exercise_id, s.signedUrl);
      });
      setPosters(m);
    })();
  }, []);
  return posters;
}
