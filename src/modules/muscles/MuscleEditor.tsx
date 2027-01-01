import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { v5 as uuidv5 } from 'uuid';
import { Icon, Row, RowGroup, Section, SelectRow, SheetBar, SwitchRow, TextRow, Tile } from '../../components/appUi';
import { BODY_SPOTS, BodyCrop, samePicture, spotsFor } from '../../components/BodyCrop';
import { GROUP_ORDER } from '../../lib/bodymap';
import { COLLECTION_COLORS, COLLECTION_ICONS, DEFAULT_COLLECTION_ICON } from '../../lib/collectionStyle';
import { useCatalog, type Catalog, type ContentMuscle } from '../../lib/content';
import { supabase } from '../../lib/supabase';
import { exercisesUsing, whereUsed } from '../../lib/whereUsed';
import { ExerciseCards } from '../exercises/ExerciseCards';
import { cap } from '../exercises/editor/form';
import { CollectionPicture, hasArt } from '../exercises/pictures';
import { Segmented } from '../programs/dayParts';

const NAMESPACE = '9e1b7c42-1f3a-4d58-9a2e-6c0b5d8f44a1'; // == SeedID namespace

type Form = Omit<ContentMuscle, 'id'>;
const spotOf = (group: string) => BODY_SPOTS[group]?.[0]?.id ?? null;
const blank = (group: string): Form => ({
  name: '',
  group_raw: group,
  sort_order: 0,
  body_map_id: spotOf(group),
  description: null,
  color_hex: null,
  icon_name: null,
  groups_by: null,
  exercises_train_muscle: null,
  enabled: true,
});

/** A muscle, or a collection like Mobility: both are rows of content_muscles, a collection's group being 'focus'. */
export default function MuscleEditor() {
  const { id } = useParams();
  const [query] = useSearchParams();
  const { catalog, error, loading } = useCatalog();
  if (loading) return <div className="p-8 text-slate-400">Loading…</div>;
  if (error || !catalog) return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  // The "new" route has no `:id`.
  const muscle = id ? catalog.musclesById.get(id) : null;
  if (muscle === undefined) return <div className="p-8 text-slate-500">This muscle doesn't exist any more.</div>;
  return <Editor key={id ?? 'new'} muscle={muscle} startAs={query.has('collection') ? 'focus' : 'chest'} catalog={catalog} />;
}

function Editor({ muscle, startAs, catalog }: { muscle: ContentMuscle | null; startAs: string; catalog: Catalog }) {
  const nav = useNavigate();
  const [start] = useState<Form>(() => {
    if (!muscle) return blank(startAs);
    const { id: _, ...rest } = muscle;
    return rest;
  });
  const [form, setForm] = useState(start);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const put = (change: Partial<Form>) => setForm((f) => ({ ...f, ...change }));

  const isCollection = form.group_raw === 'focus';
  const word = isCollection ? 'collection' : 'muscle';
  const changed = JSON.stringify(form) !== JSON.stringify(start);
  const spots = spotsFor(form.group_raw, muscle?.id);
  const isCardio = !!muscle && isCollection && muscle.name.trim().toLowerCase() === 'cardio';
  const using = muscle ? exercisesUsing(catalog, muscle.id) : [];
  // The ones filed here; a muscle that's only also worked would list half the catalog.
  const filed = using.filter((e) => [e.primary_muscle_id, e.collection_id, ...(e.additional_primary_muscle_ids ?? [])].includes(muscle!.id));

  const leave = (to: string) => (!changed || confirm('Discard changes?')) && nav(to);

  async function save() {
    const name = form.name.trim();
    if (catalog.muscles.some((m) => m.id !== muscle?.id && m.name.trim().toLowerCase() === name.toLowerCase())) {
      return setError(`There's already one called "${name}".`);
    }
    if (muscle?.enabled && !form.enabled && using.length && !confirm(`Turn off ${name}? ${using.length === 1 ? '1 exercise still uses' : `${using.length} exercises still use`} it, and new accounts would get ${using.length === 1 ? 'it' : 'them'} without it.`)) return;
    const row = { ...form, name, description: form.description?.trim() || null };
    setSaving(true);
    const table = supabase.from('content_muscles');
    // A new one goes last in its group. Its id comes from its name, as the app's does.
    const { error } = muscle
      ? await table.update(row).eq('id', muscle.id)
      : await table.insert({ id: uuidv5(name, NAMESPACE), ...row, sort_order: Math.max(-1, ...catalog.muscles.filter((m) => m.group_raw === form.group_raw).map((m) => m.sort_order)) + 1 });
    setSaving(false);
    if (!error) nav('/exercises');
    else setError(/duplicate key/i.test(error.message) ? `There's already one that started out as "${name}". Pick another name.` : `Couldn't save: ${error.message}`);
  }

  async function remove() {
    if (!muscle) return;
    setSaving(true);
    try {
      const used = await whereUsed(muscle.id, catalog);
      if (used.length) return setError(`Can't delete ${muscle.name} while it's used by ${used.join(', ')}. Take it off those first.`);
      if (!confirm(`Delete ${muscle.name}? This can't be undone. People who already have it keep it.`)) return;
      const { error } = await supabase.from('content_muscles').delete().eq('id', muscle.id);
      if (error) throw new Error(error.message);
      nav('/exercises');
    } catch (e) {
      setError(`Couldn't delete: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <SheetBar
        title={muscle?.name ?? `New ${word}`}
        closeIcon="back"
        onClose={() => leave('/exercises')}
        actionLabel={saving ? 'Saving…' : 'Save'}
        actionDisabled={saving || !changed || !form.name.trim()}
        onAction={save}
      />
      <div className="flex-1 overflow-y-auto px-4 pb-16 pt-2">
        <div className="mx-auto flex max-w-xl flex-col gap-6">
          {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-[15px] text-red-600">{error}</p>}

          <div className="grid place-items-center">
            {isCollection ? <CollectionPicture collection={form} size={112} /> : <BodyCrop muscles={[{ id: muscle?.id ?? '', ...form }]} size={128} />}
          </div>

          {!muscle && (
            <Segmented
              label="What it is"
              value={isCollection ? 'focus' : 'muscle'}
              options={[{ value: 'muscle', label: 'Muscle' }, { value: 'focus', label: 'Collection' }]}
              onChange={(v) => setForm({ ...blank(v === 'focus' ? 'focus' : 'chest'), name: form.name, enabled: form.enabled })}
            />
          )}

          <Section title="Name" note={isCardio ? 'Cardio keeps its name: the app looks for it by name.' : isCollection ? 'A collection is a kind of training, like Mobility or Power.' : null}>
            <RowGroup>
              {isCardio ? <Row title={form.name} /> : <TextRow label="Name" value={form.name} placeholder={isCollection ? 'Sprints' : 'Upper Chest'} onChange={(name) => put({ name })} strong />}
              {!isCollection && (
                <SelectRow
                  title="Muscle group"
                  value={form.group_raw}
                  options={GROUP_ORDER.map((g) => ({ value: g, label: cap(g) }))}
                  onChange={(group_raw) => put({ group_raw, body_map_id: spotOf(group_raw) })}
                />
              )}
            </RowGroup>
          </Section>

          {!isCollection && spots.length > 1 && (
            <Section title="On the body" note="What lights up in the app's pictures.">
              <div className="grid grid-cols-2 gap-2">
                {spots.map((s) => {
                  const on = samePicture(form.body_map_id, s.id);
                  return (
                    <Tile
                      key={s.id}
                      picture={<BodyCrop muscles={[{ id: muscle?.id ?? '', ...form, body_map_id: s.id }]} size={44} />}
                      name={s.label}
                      on={on}
                      onPress={() => !on && put({ body_map_id: s.id })}
                    />
                  );
                })}
              </div>
            </Section>
          )}

          {isCollection && <Look form={form} put={put} />}

          {isCollection && (
            <Section title="Its exercises">
              <RowGroup>
                <SelectRow
                  title="Grouped by"
                  value={form.groups_by ?? 'variation'}
                  options={[{ value: 'variation', label: 'Movement' }, { value: 'muscle', label: 'Muscle' }]}
                  onChange={(groups_by) => put({ groups_by })}
                />
                <SwitchRow
                  title="Count toward their muscles"
                  subtitle="Off for work like mobility that doesn't build the muscle. It's only the starting point for new exercises here."
                  value={form.exercises_train_muscle ?? true}
                  onChange={(exercises_train_muscle) => put({ exercises_train_muscle })}
                />
              </RowGroup>
            </Section>
          )}

          <Section title="Description" note="Only the old app shows this so far.">
            <textarea
              value={form.description ?? ''}
              onChange={(e) => put({ description: e.target.value || null })}
              aria-label="Description"
              placeholder={isCollection ? 'What this kind of training is for' : 'The movement that works it'}
              className="min-h-[84px] rounded-2xl bg-slate-100 px-4 py-3.5 text-[17px] outline-none placeholder:text-slate-400 focus:ring-[1.5px] focus:ring-accent"
            />
          </Section>

          <RowGroup>
            <SwitchRow title="In the app" subtitle="Turn it off and new accounts don't get it. People who have it keep it." value={form.enabled} onChange={(enabled) => put({ enabled })} />
          </RowGroup>

          {muscle && (
            <Section title={`Exercises ${filed.length}`}>
              <ExerciseCards exercises={filed} catalog={catalog} onOpen={(id) => leave(`/exercises/${id}`)} />
            </Section>
          )}

          {muscle && <RowGroup><Row title={`Delete ${word}`} destructive chevron={false} onPress={() => !saving && remove()} /></RowGroup>}
        </div>
      </div>
    </div>
  );
}

/** A collection's color and icon, the same choices the app offers. */
function Look({ form, put }: { form: Form; put: (change: Partial<Form>) => void }) {
  const color = (form.color_hex ?? '#2563EB').toUpperCase();
  const icon = form.icon_name ?? DEFAULT_COLLECTION_ICON;
  return (
    <>
      <Section title="Color">
        <div role="radiogroup" aria-label="Color" className="grid grid-cols-8 justify-items-center gap-y-3 rounded-[20px] bg-slate-100 p-4">
          {COLLECTION_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              role="radio"
              aria-checked={hex === color}
              aria-label={hex}
              onClick={() => put({ color_hex: hex })}
              style={{ backgroundColor: hex }}
              className={`grid size-9 place-items-center rounded-full text-white ${hex === color ? 'ring-2 ring-ink ring-offset-2 ring-offset-slate-100' : ''}`}
            >
              {hex === color && <Icon name="check" size={16} width={3} />}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Icon" note={hasArt(form.name) ? 'The app has its own picture for this one, so the icon rarely shows.' : 'The app draws its own version of these.'}>
        <div role="radiogroup" aria-label="Icon" className="grid grid-cols-8 justify-items-center gap-y-2 rounded-[20px] bg-slate-100 p-3">
          {COLLECTION_ICONS.map((i) => (
            <button
              key={i.value}
              type="button"
              role="radio"
              aria-checked={i.value === icon}
              aria-label={i.label}
              title={i.label}
              onClick={() => put({ icon_name: i.value })}
              className={`grid size-11 place-items-center rounded-[14px] border-[1.5px] text-xl ${i.value === icon ? 'border-accent bg-selected' : 'border-transparent hover:bg-slate-200'}`}
            >
              {i.emoji}
            </button>
          ))}
        </div>
      </Section>
    </>
  );
}
