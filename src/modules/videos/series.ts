import type { Video } from './data';

// The "Most saved" series: Jason tries an exercise a lot of people saved. Every
// video starts and ends the same way, so a new one comes with its script.

/** Once Slots can be downloaded, the ending says where to get it. */
const APP_IS_OUT = false;

/** As it's said in "anytime I go to do chest". */
export const MUSCLES = ['chest', 'back', 'lats', 'shoulders', 'side delts', 'rear delts', 'biceps', 'triceps', 'forearms', 'core', 'quads', 'hamstrings', 'glutes', 'calves'];

/** A link worth opening, or null. */
export function asLink(text: string): string | null {
  try {
    const url = new URL(text.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/** TikTok links name the person who posted: tiktok.com/@name/video/123. */
const poster = (link: string | null) => link?.match(/^https?:\/\/(?:[\w-]+\.)*tiktok\.com\/(@[\w.]+)/i)?.[1] ?? null;

/** 53,214 is said "53,000", and 1,240,000 "1.2 million". Always rounded down. */
export function sayCount(n: number): string {
  if (n >= 1_000_000) return `${Math.floor(n / 100_000) / 10} million`;
  return (n >= 1000 ? Math.floor(n / 1000) * 1000 : n).toLocaleString('en-US');
}

export function mostSaved({ exercise, saves, muscle, link }: { exercise: string; saves: number; muscle: string; link: string }): Pick<Video, 'title' | 'kind' | 'hook' | 'points' | 'shots' | 'screen_text' | 'caption' | 'source_url'> {
  const count = sayCount(saves);
  const url = asLink(link);
  const by = poster(url);
  return {
    title: exercise,
    kind: 'saved',
    hook: `${count} people saved this exercise. Let’s try it.`,
    points: [
      'Give one tip while you do it, then say how it felt',
      'Verdict: “Worth the save” or “I’d skip it”',
      `“You know what’s cool? My program just tells me what muscle to hit, so anytime I go to do ${muscle}, I can choose this exercise.”`,
      'If you’d skip it, say this instead: “This one’s not going in my workout.”',
      APP_IS_OUT ? '“The app’s called Slots. Follow me on there and you can save it too.”' : '“I’m building an app for this. Follow along.”',
    ].join('\n'),
    shots: [
      '2 to 3 seconds of their video',
      'You setting up',
      'You doing it, full reps',
      'Your face right after the set, giving the verdict',
      `Screen recording for “You know what’s cool?”: tap the ${muscle} slot, then choose this exercise`,
    ].map((text) => ({ text, done: false })),
    screen_text: `${count} saves. Worth it?`,
    caption: [
      'Would you try this one?',
      by && `Original video by ${by}`,
      APP_IS_OUT ? 'Slots is on the App Store. The link’s in my bio.' : 'Slots is coming to iPhone. Follow along to see when it’s out.',
    ].filter(Boolean).join('\n\n'),
    source_url: url ?? '',
  };
}
