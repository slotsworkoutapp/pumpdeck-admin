import type { ContentMuscle } from '../lib/content';

/// Anatomical groups, in the order the app renders them.
export const GROUPS = ['chest', 'back', 'shoulders', 'legs', 'core', 'biceps', 'triceps', 'forearms'];

export type PickMuscle = { id: string; name: string; group: string; sort_order: number };

/// Every enabled muscle in anatomical order — group order first, then the
/// catalog's own order within a group. One flat list, because that's what the
/// picker scrolls through.
export function orderedMuscles(muscles: ContentMuscle[] | undefined): PickMuscle[] {
  const out: PickMuscle[] = [];
  for (const g of GROUPS) {
    const members = (muscles ?? [])
      .filter((m) => m.enabled !== false && m.group_raw === g)
      .sort((a, b) => a.sort_order - b.sort_order);
    for (const m of members) out.push({ id: m.id, name: m.name, group: g, sort_order: m.sort_order });
  }
  return out;
}

/// `groups` is derived, never edited: the set of groups the chosen muscles
/// belong to, so a coarse consumer still sees something sane.
export function groupsForMuscles(all: PickMuscle[], ids: string[]): string[] {
  const byId = new Map(all.map((m) => [m.id, m.group]));
  const gs = new Set(ids.map((id) => byId.get(id)).filter(Boolean) as string[]);
  return GROUPS.filter((g) => gs.has(g));
}

/// Expand group names to their muscle ids — how a day written before per-muscle
/// assignments (migration 0153) is read.
export function musclesForGroups(all: PickMuscle[], groups: string[]): string[] {
  const set = new Set(groups);
  return all.filter((m) => set.has(m.group)).map((m) => m.id);
}
