import { BodyCrop, GroupCrop } from '../../components/BodyCrop';
import { DEFAULT_COLLECTION_ICON, iconEmoji } from '../../lib/collectionStyle';
import type { Catalog, ContentMuscle } from '../../lib/content';
import { REGION_GROUPS, type BodyRegion } from '../../lib/regions';

/** The collections the app ships a picture for. It finds them by name. */
const ART = ['cardio', 'conditioning', 'mobility', 'plyometrics', 'power'];
const slug = (name: string) => name.trim().toLowerCase().replace(/\s+/g, '-');
export const hasArt = (name: string) => ART.includes(slug(name));

/** A collection's picture as the app draws it: its own art, else its icon on a wash of its colour. */
export function CollectionPicture({ collection: c, size }: { collection: Pick<ContentMuscle, 'name' | 'icon_name' | 'color_hex'>; size: number }) {
  if (hasArt(c.name)) return <img src={`/collections/${slug(c.name)}.png`} alt="" className="shrink-0 object-contain" style={{ width: size, height: size }} />;
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-[22%]" style={{ width: size, height: size, fontSize: size * 0.5, backgroundColor: `color-mix(in srgb, ${c.color_hex ?? '#2563EB'} 14%, white)` }}>
      {iconEmoji(c.icon_name ?? DEFAULT_COLLECTION_ICON)}
    </span>
  );
}

/** Where exercises are filed on the body: a muscle group, or a region like upper body. Nothing for the rest. */
export function FilingPicture({ filing, catalog, size }: { filing: string; catalog: Catalog; size: number }) {
  const region = REGION_GROUPS[filing as BodyRegion];
  if (region) return <BodyCrop muscles={catalog.muscles.filter((m) => region.includes(m.group_raw))} side="front" size={size} />;
  if (!catalog.muscles.some((m) => m.group_raw === filing && m.body_map_id)) return null;
  return <GroupCrop group={filing} muscles={catalog.muscles} size={size} />;
}

/** The app's mark, faint: what stands in for a missing picture (slots-app's SlotPlaceholder). */
export function SlotMark({ size }: { size: number }) {
  return (
    <svg aria-hidden viewBox="0 0 100 100" width={size} height={size} className="text-slate-500 opacity-[0.28]" stroke="currentColor" strokeWidth={10} strokeLinecap="round">
      <path d="M50 7v24M50 69v24M7 50h24M69 50h24" />
    </svg>
  );
}

/** An exercise with no picture yet. */
export function SlotPlaceholder({ size }: { size: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-[10px] bg-slate-100" style={{ width: size, height: size }}>
      <SlotMark size={Math.round(size * 0.62)} />
    </span>
  );
}
