import { GROUP_ORDER } from './bodymap';

// Upper body, lower body and full body, for warm-ups and stretches. A region
// has no column of its own: it's an exact set of whole groups in
// primary_groups_raw, the same sets as slots-app's body-regions.ts. Core is in
// all three.

export type BodyRegion = 'upper' | 'lower' | 'full';

export const BODY_REGIONS: readonly BodyRegion[] = ['upper', 'lower', 'full'];

export const REGION_GROUPS: Record<BodyRegion, readonly string[]> = {
  upper: GROUP_ORDER.filter((g) => g !== 'legs'),
  lower: ['legs', 'core'],
  full: GROUP_ORDER,
};

export const REGION_LABEL: Record<BodyRegion, string> = { upper: 'Upper body', lower: 'Lower body', full: 'Full body' };

/** The region these groups are exactly, in any order; else null. */
export function regionOf(groups: readonly string[] | null | undefined): BodyRegion | null {
  const set = new Set(groups);
  return BODY_REGIONS.find((r) => set.size === REGION_GROUPS[r].length && REGION_GROUPS[r].every((g) => set.has(g))) ?? null;
}
