import { memo } from 'react';
import shapes from '../lib/bodyShapes.json';
import { GROUP_COLORS } from '../lib/bodymap';
import type { ContentMuscle } from '../lib/content';

// The Slots app's small body pictures: a figure zoomed onto the lit muscles
// (slots-app/src/features/catalog/body-map.tsx, BodyCrop). MAP, BOXES and the
// Core rule are copies of that file's; the outlines are bodyShapes.json. Male figure only:
// the dashboard has no signed-in body to match.

type Side = 'front' | 'back';
type Box = [number, number, number, number];
type SideSlugs = { front: string[]; back: string[]; home: Side };

/** muscles.body_map_id → the figure's regions on each side. */
const MAP: Record<string, SideSlugs> = {
  'upper-chest': { front: ['chest'], back: [], home: 'front' },
  chest: { front: ['chest'], back: [], home: 'front' },
  'lower-chest': { front: ['chest'], back: [], home: 'front' },
  'upper-back': { front: [], back: ['upper-back'], home: 'back' },
  rhomboids: { front: [], back: ['upper-back', 'trapezius'], home: 'back' },
  trapezius: { front: ['trapezius'], back: ['trapezius'], home: 'back' },
  'upper-trapezius': { front: ['trapezius'], back: ['trapezius'], home: 'back' },
  'lower-trapezius': { front: [], back: ['trapezius'], home: 'back' },
  'lower-back': { front: [], back: ['lower-back'], home: 'back' },
  'front-deltoid': { front: ['deltoids'], back: [], home: 'front' },
  deltoids: { front: ['deltoids'], back: ['deltoids'], home: 'front' },
  'rear-deltoid': { front: [], back: ['deltoids'], home: 'back' },
  'rotator-cuff': { front: [], back: ['deltoids'], home: 'back' },
  biceps: { front: ['biceps'], back: [], home: 'front' },
  triceps: { front: ['triceps'], back: ['triceps'], home: 'back' },
  forearm: { front: ['forearm'], back: ['forearm'], home: 'front' },
  core: { front: ['abs', 'obliques'], back: [], home: 'front' },
  abs: { front: ['abs'], back: [], home: 'front' },
  'upper-abs': { front: ['abs'], back: [], home: 'front' },
  'lower-abs': { front: ['abs'], back: [], home: 'front' },
  obliques: { front: ['obliques'], back: [], home: 'front' },
  serratus: { front: ['obliques'], back: [], home: 'front' },
  quadriceps: { front: ['quadriceps'], back: [], home: 'front' },
  'inner-quad': { front: ['quadriceps'], back: [], home: 'front' },
  'outer-quad': { front: ['quadriceps'], back: [], home: 'front' },
  'hip-flexors': { front: ['quadriceps', 'adductors'], back: [], home: 'front' },
  hamstring: { front: [], back: ['hamstring'], home: 'back' },
  gluteal: { front: [], back: ['gluteal'], home: 'back' },
  adductors: { front: ['adductors'], back: ['adductors'], home: 'front' },
  abductors: { front: [], back: ['gluteal'], home: 'back' },
  calves: { front: ['calves'], back: ['calves'], home: 'back' },
  tibialis: { front: ['tibialis'], back: [], home: 'front' },
  neck: { front: ['neck'], back: ['neck'], home: 'front' },
};

/** The Core muscle. Its id comes from its name, so it's the same here and in every account. */
const CORE_MUSCLE_ID = '18880efd-5ab7-5aec-8aa8-0ef954a876a4';

/**
 * The regions a muscle lights. Core is saved as "abs", the same as Upper Abs
 * and Lower Abs, but it means the whole core, obliques too.
 */
const regionsOf = (m: ContentMuscle): SideSlugs | undefined => MAP[m.body_map_id === 'abs' && m.id === CORE_MUSCLE_ID ? 'core' : (m.body_map_id ?? '')];

/** The spots worth offering in each group. Ids left out draw the same picture as one here. */
export const BODY_SPOTS: Record<string, { id: string; label: string }[]> = {
  chest: [{ id: 'chest', label: 'Chest' }],
  back: [{ id: 'upper-back', label: 'Lats' }, { id: 'rhomboids', label: 'Upper back' }, { id: 'trapezius', label: 'Traps' }, { id: 'lower-back', label: 'Lower back' }],
  shoulders: [{ id: 'front-deltoid', label: 'Front' }, { id: 'deltoids', label: 'Front and back' }, { id: 'rear-deltoid', label: 'Rear' }],
  legs: [
    { id: 'quadriceps', label: 'Quads' }, { id: 'hamstring', label: 'Hamstrings' }, { id: 'gluteal', label: 'Glutes' }, { id: 'hip-flexors', label: 'Hip flexors' },
    { id: 'adductors', label: 'Inner thigh' }, { id: 'calves', label: 'Calves' }, { id: 'tibialis', label: 'Shins' },
  ],
  core: [{ id: 'abs', label: 'Abs' }, { id: 'obliques', label: 'Sides' }],
  biceps: [{ id: 'biceps', label: 'Biceps' }],
  triceps: [{ id: 'triceps', label: 'Triceps' }],
  forearms: [{ id: 'forearm', label: 'Forearms' }],
};

/** The spots to offer one muscle: its group's, with Core's "abs" named for all it lights. */
export const spotsFor = (group: string, muscleId: string | undefined) =>
  (BODY_SPOTS[group] ?? []).map((s) => (muscleId === CORE_MUSCLE_ID && s.id === 'abs' ? { ...s, label: 'Abs and sides' } : s));

/** True when two body map ids light up the same regions. */
export const samePicture = (a: string | null, b: string | null) => a === b || (!!a && !!b && !!MAP[a] && !!MAP[b] && JSON.stringify([MAP[a].front, MAP[a].back]) === JSON.stringify([MAP[b].front, MAP[b].back]));

/** Where each region sits, as fractions of the figure's width and height. */
const BOXES: Record<Side, Record<string, Box>> = {
  front: {
    chest: [0.347, 0.218, 0.658, 0.303],
    obliques: [0.352, 0.288, 0.654, 0.454],
    abs: [0.415, 0.294, 0.584, 0.495],
    biceps: [0.251, 0.279, 0.755, 0.344],
    triceps: [0.276, 0.266, 0.729, 0.357],
    neck: [0.451, 0.166, 0.554, 0.218],
    trapezius: [0.394, 0.193, 0.616, 0.216],
    deltoids: [0.266, 0.205, 0.75, 0.275],
    adductors: [0.379, 0.447, 0.628, 0.621],
    quadriceps: [0.332, 0.46, 0.673, 0.657],
    tibialis: [0.359, 0.672, 0.647, 0.83],
    calves: [0.344, 0.696, 0.661, 0.851],
    forearm: [0.17, 0.344, 0.836, 0.474],
  },
  back: {
    neck: [0.412, 0.15, 0.581, 0.202],
    trapezius: [0.385, 0.205, 0.608, 0.327],
    deltoids: [0.262, 0.213, 0.73, 0.275],
    'upper-back': [0.319, 0.222, 0.673, 0.404],
    triceps: [0.241, 0.263, 0.752, 0.369],
    'lower-back': [0.353, 0.336, 0.637, 0.442],
    forearm: [0.159, 0.358, 0.835, 0.475],
    gluteal: [0.346, 0.424, 0.649, 0.538],
    adductors: [0.435, 0.54, 0.558, 0.596],
    hamstring: [0.328, 0.512, 0.664, 0.696],
    calves: [0.339, 0.671, 0.656, 0.891],
  },
};
const WHOLE: Box = [0.07, 0.06, 0.93, 0.93];

const GROUP_SIDE: Record<string, Side> = { back: 'back', triceps: 'back' };
const FIGURE_W = 724;
const FIGURE_H = 1448;
/** The back figure is drawn to the right of the front one. */
const OFFSET: Record<Side, number> = { front: 0, back: 724 };

/** A square picture of the body zoomed onto these muscles, lit in their group's colour. */
export const BodyCrop = memo(function BodyCrop({
  muscles,
  size,
  side: given,
  fill = 0.8,
}: {
  muscles: ContentMuscle[];
  size: number;
  side?: Side;
  /** How much of the square the lit area fills. */
  fill?: number;
}) {
  const homes = muscles.map((m) => regionsOf(m)?.home).filter(Boolean);
  const side: Side = given ?? (homes.length && !homes.includes('front') ? 'back' : 'front');

  const lit = new Map<string, string>();
  for (const m of muscles) {
    for (const slug of regionsOf(m)?.[side] ?? []) lit.set(slug, GROUP_COLORS[m.group_raw] ?? '#606873');
  }
  const boxes = [...lit.keys()].map((s) => BOXES[side][s]).filter(Boolean);
  const [x0, y0, x1, y1] = boxes.length
    ? boxes.reduce<Box>((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], [1, 1, 0, 0])
    : WHOLE;

  // The figure's height in squares, never zoomed past 4 times its whole fit.
  const zoom = Math.min(fill / ((x1 - x0) / 2), fill / (y1 - y0), 4);
  const window = FIGURE_H / zoom;
  const left = OFFSET[side] + ((x0 + x1) / 2) * FIGURE_W - window / 2;
  const top = ((y0 + y1) / 2) * FIGURE_H - window / 2;

  return (
    <svg width={size} height={size} viewBox={`${left} ${top} ${window} ${window}`} className="shrink-0" aria-hidden>
      {shapes[side].map((s, i) => (
        <path key={i} d={s.d} fill={lit.get(s.slug) ?? 'var(--color-slate-300)'} />
      ))}
    </svg>
  );
});

/** The whole figure, front and back, with everything a day trains lit. */
export function BodyPair({ muscles, height }: { muscles: ContentMuscle[]; height: number }) {
  return (
    <span className="flex justify-center">
      {(['front', 'back'] as const).map((side) => {
        const lit = new Map(muscles.flatMap((m) => (regionsOf(m)?.[side] ?? []).map((slug) => [slug, GROUP_COLORS[m.group_raw]] as const)));
        return (
          <svg key={side} width={height / 2} height={height} viewBox={`${OFFSET[side]} 0 ${FIGURE_W} ${FIGURE_H}`} aria-hidden>
            {shapes[side].map((s, i) => (
              <path key={i} d={s.d} fill={lit.get(s.slug) ?? 'var(--color-slate-300)'} />
            ))}
          </svg>
        );
      })}
    </span>
  );
}

/** A whole group, every muscle in it lit, from the side it's best seen. */
export function GroupCrop({ group, muscles, size }: { group: string; muscles: ContentMuscle[]; size: number }) {
  return <BodyCrop muscles={muscles.filter((m) => m.group_raw === group)} side={GROUP_SIDE[group] ?? 'front'} size={size} />;
}
