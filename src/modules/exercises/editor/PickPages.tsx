import { SlotMark } from '../pictures';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { EquipmentPicture, Icon, Row, RowGroup, SheetBar, SwitchRow, Tile, type IconName } from '../../../components/appUi';
import { BodyCrop, GroupCrop } from '../../../components/BodyCrop';
import { BODY_REGIONS, REGION_GROUPS, REGION_LABEL, regionOf } from '../../../lib/regions';
import { GROUP_ORDER } from '../../../lib/bodymap';
import { kindsOf, type Catalog, type ContentMuscle } from '../../../lib/content';
import { showsUnderMuscles } from '../../../lib/filing';
import { iconEmoji } from '../../../lib/collectionStyle';
import { cap, collectionsOf, familiesFor, isStretchy, isMixed, KINDS, membersOf, primariesOf, toggled, toggleGroup, toggleKind, togglePrimary, toggleRegion, toggleTagged, TYPES, type Form, type SetForm } from './form';
import { RestPicker } from './RestPicker';

// The editor's pick pages, as in the app: each row opens one, sliding in from
// the right over the page. ‹ or Escape goes back, and a single choice goes
// straight back once picked.

export type Page = 'type' | 'kind' | 'equipment' | 'rest' | 'primary' | 'secondary' | 'tagged' | 'collection' | 'variation';

const TITLES: Record<Page, string> = {
  type: 'Logged as',
  kind: 'Used as',
  equipment: 'Equipment',
  rest: 'Default rest',
  primary: 'Primary muscle',
  secondary: 'Secondary muscles',
  tagged: 'Muscles',
  collection: 'Collection',
  variation: 'Movement',
};

/** The app's names for the equipment values. */
export const EQUIPMENT = [
  ['none', 'Bodyweight'],
  ['barbell', 'Barbell'],
  ['dumbbell', 'Dumbbell'],
  ['kettlebell', 'Kettlebell'],
  ['machine', 'Machine'],
  ['cable', 'Cable'],
  ['plate', 'Plate'],
  ['band', 'Band'],
  ['other', 'Other'],
] as const;

type Props = {
  page: Page;
  form: Form;
  setForm: SetForm;
  catalog: Catalog;
  posters: Map<string, string>;
  exerciseId: string | null;
  onClosed: () => void;
};

export default function PickPages(props: Props) {
  const { page, onClosed } = props;
  const [closing, setClosing] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const back = () => setClosing(true);

  useEffect(() => {
    root.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setClosing(true);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (!closing) return;
    const t = setTimeout(onClosed, 200);
    return () => clearTimeout(t);
    // onClosed is a new function each render; only closing starts the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  return (
    <div ref={root} tabIndex={-1} role="dialog" aria-label={TITLES[page]} className={`absolute inset-0 z-10 flex flex-col bg-white outline-none ${closing ? 'slide-out' : 'slide-in'}`}>
      <SheetBar title={TITLES[page]} onClose={back} closeIcon="back" />
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-4 pb-12">
        <Body {...props} back={back} />
      </div>
    </div>
  );
}

const Intro = ({ children }: { children: ReactNode }) => <p className="text-[15px] leading-5 text-slate-500">{children}</p>;

function Body({ page, form, setForm, catalog, posters, exerciseId, back }: Props & { back: () => void }) {
  const put = (change: Partial<Form>) => setForm((f) => ({ ...f, ...change }));
  switch (page) {
    case 'type':
      return <Choices options={TYPES} value={form.type_raw} onPick={(v) => { put({ type_raw: v }); back(); }} />;
    case 'kind':
      return (
        <>
          <Intro>Pick all that fit.</Intro>
          <Choices options={KINDS} value={kindsOf(form)} onPick={(v) => setForm((f) => toggleKind(f, v))} />
        </>
      );
    case 'equipment':
      return (
        <>
          <Intro>What it needs. People say what they own, and the app hides the rest.</Intro>
          <Choices
            options={EQUIPMENT.map(([value, label]) => ({ value, label, picture: <EquipmentPicture value={value} size={32} /> }))}
            value={form.equipment}
            onPick={(v) => { put({ equipment: v }); back(); }}
          />
        </>
      );
    case 'rest':
      return (
        <>
          <RestPicker value={form.default_rest_seconds} onChange={(s) => put({ default_rest_seconds: s })} />
          <p className="text-[13px] text-slate-500">The rest timer starts with this after each set.</p>
        </>
      );
    case 'collection':
      return <Collections form={form} put={put} catalog={catalog} isNew={!exerciseId} />;
    case 'variation':
      return <Variations form={form} catalog={catalog} posters={posters} exerciseId={exerciseId} onPick={(key) => { put({ movement_family_key: key }); back(); }} />;
    case 'primary':
      return (
        <Muscles
          intro="The muscles it trains. Each counts a full set and can offer this exercise in its program slots. Most exercises have one."
          catalog={catalog}
          selected={primariesOf(form)}
          main={form.primary_muscle_id}
          onToggle={(id) => setForm((f) => togglePrimary(f, id, catalog, exerciseId))}
        />
      );
    case 'secondary':
      return (
        <Muscles
          intro="Muscles that help. Each counts half a set, and no slot."
          catalog={catalog}
          selected={form.secondary_muscle_ids}
          locked={primariesOf(form)}
          onToggle={(id) => setForm((f) => ({ ...f, secondary_muscle_ids: toggled(f.secondary_muscle_ids, id) }))}
        />
      );
    case 'tagged':
      return <Tagged form={form} setForm={setForm} catalog={catalog} />;
  }
}

type Option = { value: string; label: string; detail?: string; icon?: IconName; picture?: ReactNode };

function Choices({ options, value, onPick }: { options: readonly Option[]; value: string | string[] | null; onPick: (v: string) => void }) {
  return (
    <RowGroup>
      {options.map((o) => (
        <Row
          key={o.value}
          title={o.label}
          subtitle={o.detail}
          leading={o.picture ?? (o.icon && <Icon name={o.icon} size={22} className="text-accent-text" />)}
          trailing={(Array.isArray(value) ? value.includes(o.value) : o.value === value) && <Icon name="check" size={18} width={2.5} className="text-accent-text" />}
          chevron={false}
          onPress={() => onPick(o.value)}
        />
      ))}
    </RowGroup>
  );
}

const Grid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-2 gap-2">{children}</div>;

/** Each body part's muscles as tiles, the muscle lit on a small body. */
function Muscles({
  intro,
  catalog,
  selected,
  locked = [],
  main,
  groups = GROUP_ORDER,
  onToggle,
}: {
  intro?: string;
  catalog: Catalog;
  selected: string[];
  /** Taken: the primaries, while choosing secondaries. */
  locked?: string[];
  main?: string | null;
  groups?: readonly string[];
  onToggle: (id: string) => void;
}) {
  return (
    <>
      {intro && <Intro>{intro}</Intro>}
      {groups.map((g) => {
        const muscles = catalog.muscles.filter((m) => m.group_raw === g && (m.enabled !== false || selected.includes(m.id)));
        return muscles.length ? (
          <section key={g} className="flex flex-col gap-2">
            <h2 className="text-[17px] font-semibold">{cap(g)}</h2>
            <Grid>
              {muscles.map((m) => {
                // A row saved with a muscle in both lists can still untick it.
                const taken = locked.includes(m.id) && !selected.includes(m.id);
                return (
                  <Tile
                    key={m.id}
                    picture={<MuscleCrop muscle={m} />}
                    name={m.name}
                    note={main === m.id && selected.length > 1 ? 'Main' : locked.includes(m.id) ? 'Primary' : null}
                    on={selected.includes(m.id)}
                    disabled={taken}
                    onPress={() => onToggle(m.id)}
                  />
                );
              })}
            </Grid>
          </section>
        ) : null;
      })}
    </>
  );
}

const MuscleCrop = ({ muscle }: { muscle: ContentMuscle }) => <BodyCrop muscles={[muscle]} size={36} />;

/// Warm-ups and stretches, as in the app: upper, lower or full body, then body
/// parts, then exact muscles for LEGS and BACK only. A quad stretch and a calf
/// stretch really are different things, and lats aren't lower back; every
/// other group stops at the group, which is how the catalog avoids a
/// chest stretch filed against Mid Chest. A group that already holds a tag
/// stays listed, so the page never hides something it would save.
function Tagged({ form, setForm, catalog }: { form: Form; setForm: SetForm; catalog: Catalog }) {
  const [shown] = useState(() =>
    GROUP_ORDER.filter((g) => g === 'legs' || g === 'back' || form.secondary_muscle_ids.some((id) => catalog.musclesById.get(id)?.group_raw === g)),
  );
  const region = regionOf(form.primary_groups_raw);
  // Also a workout: its exact muscles are its primary and secondary ones.
  const mixed = isMixed(form);
  return (
    <>
      <Intro>
        {mixed
          ? 'The part of the body it gets ready or loosens. Leave it empty to use its own muscles.'
          : 'Most warm-ups and stretches are upper or lower body. Or choose body parts, or for legs and back, the exact muscles.'}
      </Intro>
      <section className="flex flex-col gap-2">
        <h2 className="text-[17px] font-semibold">Upper or lower body</h2>
        <Grid>
          {BODY_REGIONS.map((r) => (
            <Tile
              key={r}
              picture={<BodyCrop muscles={catalog.muscles.filter((m) => REGION_GROUPS[r].includes(m.group_raw))} side="front" size={36} />}
              name={REGION_LABEL[r]}
              on={region === r}
              onPress={() => setForm((f) => toggleRegion(f, r, catalog))}
            />
          ))}
        </Grid>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-[17px] font-semibold">Body parts</h2>
        <Grid>
          {GROUP_ORDER.map((g) => (
            <Tile
              key={g}
              picture={<GroupCrop group={g} muscles={catalog.muscles} size={36} />}
              name={cap(g)}
              on={form.primary_groups_raw.includes(g)}
              onPress={() => setForm((f) => toggleGroup(f, g))}
            />
          ))}
        </Grid>
      </section>
      {!mixed && (
        <Muscles
          catalog={catalog}
          groups={shown}
          selected={form.secondary_muscle_ids}
          onToggle={(id) => setForm((f) => toggleTagged(f, id, catalog))}
        />
      )}
    </>
  );
}

const COLLECTION_ART = ['cardio', 'conditioning', 'mobility', 'plyometrics', 'power'];

/// One collection here, where the app allows several: the default catalog
/// stores a single `collection_id`.
function Collections({ form, put, catalog, isNew }: { form: Form; put: (c: Partial<Form>) => void; catalog: Catalog; isNew: boolean }) {
  const cardio = form.type_raw === 'cardio';
  const tagged = !!form.primary_muscle_id || form.secondary_muscle_ids.length > 0;
  const counts = !cardio && tagged && (!!form.collection_id || !form.trains_tagged_muscle);
  // Something to show under: a muscle, or a whole group (a warm-up filed under Legs).
  const shows = !cardio && !!form.collection_id && (tagged || form.primary_groups_raw.length > 0);
  return (
    <>
      <Intro>Collections like Mobility or Power get their own page and program slots. Pick one, or none.</Intro>
      <Grid>
        {collectionsOf(catalog)
          .filter((c) => c.enabled !== false || c.id === form.collection_id)
          .map((c) => {
            const slug = c.name.trim().toLowerCase().replace(/\s+/g, '-');
            return (
              <Tile
                key={c.id}
                picture={
                  COLLECTION_ART.includes(slug) ? (
                    <img src={`/collections/${slug}.png`} alt="" className="size-10 shrink-0 object-contain" />
                  ) : (
                    <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-white text-xl">{iconEmoji(c.icon_name)}</span>
                  )
                }
                name={c.name}
                on={form.collection_id === c.id}
                onPress={() => {
                  if (form.collection_id === c.id) return put({ collection_id: null });
                  // A new exercise takes the collection's default, as in the app.
                  put({ collection_id: c.id, ...(isNew && { trains_tagged_muscle: c.exercises_train_muscle !== false }) });
                }}
              />
            );
          })}
      </Grid>
      {(counts || shows) && (
        <RowGroup>
          {counts && (
            <SwitchRow
              title="Counts toward its muscles"
              subtitle="Off for work like mobility that doesn't build the muscle"
              value={form.trains_tagged_muscle}
              onChange={(v) => put({ trains_tagged_muscle: v })}
            />
          )}
          {shows && (
            <SwitchRow
              title="Shows under its muscles"
              subtitle="Also offered in its muscles' slots, not only its collection's"
              value={showsUnderMuscles(form)}
              onChange={(v) => put({ shows_under_muscles: v })}
            />
          )}
        </RowGroup>
      )}
    </>
  );
}

function Variations({ form, catalog, posters, exerciseId, onPick }: { form: Form; catalog: Catalog; posters: Map<string, string>; exerciseId: string | null; onPick: (key: string | null) => void }) {
  const muscle = !isStretchy(form) && form.primary_muscle_id ? catalog.musclesById.get(form.primary_muscle_id)?.name : null;
  const families = [...familiesFor(catalog, form)].sort((a, b) => a.display_name.localeCompare(b.display_name));
  return (
    <>
      <Intro>A movement is a group of similar exercises: the different ways to do it. A program can hold the movement, and people pick which version each time they train.</Intro>
      <div className="flex flex-col gap-2">
        <VariationCard title="None" detail="Not part of a movement" on={!form.movement_family_key} onPress={() => onPick(null)} />
        <h2 className="pt-4 text-[15px] font-semibold text-slate-500">{muscle ? `${muscle} movements` : 'Movements'}</h2>
        {families.map((f) => {
          const members = membersOf(catalog, f.key, exerciseId);
          return (
            <VariationCard
              key={f.key}
              title={f.display_name}
              detail={members.length ? `${members.length} other ${members.length === 1 ? 'exercise' : 'exercises'}` : 'No other exercises yet'}
              on={form.movement_family_key === f.key}
              onPress={() => onPick(f.key)}
            >
              {members.length > 0 && (
                <span className="flex gap-2 overflow-x-auto pb-1">
                  {members.map((e) => (
                    <span key={e.id} className="w-16 shrink-0">
                      <Poster url={posters.get(e.id)} className="size-16 rounded-[14px]" />
                      <span className="mt-1 line-clamp-2 text-xs">{e.name}</span>
                    </span>
                  ))}
                </span>
              )}
            </VariationCard>
          );
        })}
      </div>
    </>
  );
}

function VariationCard({ title, detail, on, onPress, children }: { title: string; detail: string; on: boolean; onPress: () => void; children?: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPress}
      className={`flex w-full flex-col gap-3 rounded-[20px] border-[1.5px] p-3 text-left ${on ? 'border-accent bg-selected' : 'border-transparent bg-slate-100 hover:bg-slate-200'}`}
    >
      <span className="flex w-full items-center gap-3">
        <span className="flex-1">
          <span className="block text-[17px] font-semibold leading-[22px]">{title}</span>
          <span className="text-[13px] text-slate-500">{detail}</span>
        </span>
        {on && <Icon name="check" size={18} width={2.5} className="text-accent-text" />}
      </span>
      {children && <span className="block w-full overflow-hidden">{children}</span>}
    </button>
  );
}

export function Poster({ url, className }: { url?: string; className: string }) {
  return url ? (
    <img src={url} alt="" loading="lazy" className={`object-cover ${className}`} />
  ) : (
    <span className={`grid place-items-center bg-white ${className}`}>
      <SlotMark size={20} />
    </span>
  );
}
