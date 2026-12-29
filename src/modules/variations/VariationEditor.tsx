import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Row, RowGroup, Section, SelectRow, SheetBar, SwitchRow, TextRow } from '../../components/appUi';
import { GroupCrop } from '../../components/BodyCrop';
import { GROUP_ORDER } from '../../lib/bodymap';
import { exercisesIn, useCatalog, type Catalog, type ContentFamily } from '../../lib/content';
import { supabase } from '../../lib/supabase';
import { exercisesUsing, whereUsed } from '../../lib/whereUsed';
import { ExerciseCards } from '../exercises/ExerciseCards';
import { cap } from '../exercises/editor/form';

/** Its permanent id, from its group and first name: "chest.incline_press". */
function newKey(group: string, name: string, taken: Map<string, unknown>): string {
  const base = `${group}.${name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join('_') || 'variation'}`;
  let key = base;
  for (let n = 2; taken.has(key); n++) key = `${base}_${n}`;
  return key;
}

export default function VariationEditor() {
  const { key } = useParams();
  const { catalog, error, loading } = useCatalog();
  if (loading) return <div className="p-8 text-slate-400">Loading…</div>;
  if (error || !catalog) return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  // The "new" route has no `:key`.
  const family = key ? catalog.familiesByKey.get(key) : null;
  if (family === undefined) return <div className="p-8 text-slate-500">This movement doesn't exist any more.</div>;
  return <Editor key={key ?? 'new'} family={family} catalog={catalog} />;
}

function Editor({ family, catalog }: { family: ContentFamily | null; catalog: Catalog }) {
  const nav = useNavigate();
  const [start] = useState(() => ({
    display_name: family?.display_name ?? '',
    muscle_group_raw: family ? family.muscle_group_raw : 'chest',
    enabled: family?.enabled ?? true,
  }));
  const [form, setForm] = useState(start);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const put = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));
  const changed = JSON.stringify(form) !== JSON.stringify(start);
  const members = family ? (family.includes ? exercisesIn(catalog, family.key) : exercisesUsing(catalog, family.key)) : [];
  const leave = (to: string) => (!changed || confirm('Discard changes?')) && nav(to);

  async function save() {
    const name = form.display_name.trim();
    const group = form.muscle_group_raw;
    // Chest and Shoulders both have a "Press", so only the same group clashes.
    if (catalog.families.some((f) => f.key !== family?.key && !f.key.startsWith('group.') && f.muscle_group_raw === group && f.display_name.trim().toLowerCase() === name.toLowerCase())) {
      return setError(`${group ? cap(group) : 'This list'} already has a movement called "${name}".`);
    }
    if (family?.enabled && !form.enabled && !family.includes && members.length && !confirm(`Turn off ${name}? ${members.length === 1 ? '1 exercise is' : `${members.length} exercises are`} still in it, and new accounts would get ${members.length === 1 ? 'it' : 'them'} without a movement.`)) return;
    const fields = { ...form, display_name: name };
    setSaving(true);
    const table = supabase.from('content_families');
    // A new one goes last in its group.
    const { error } = family
      ? await table.update(fields).eq('key', family.key)
      : await table.insert({
          key: newKey(group ?? 'other', name, catalog.familiesByKey),
          ...fields,
          sort_order: Math.max(-1, ...catalog.families.filter((f) => f.muscle_group_raw === group).map((f) => f.sort_order)) + 1,
        });
    setSaving(false);
    if (error) setError(`Couldn't save: ${error.message}`);
    else nav('/exercises');
  }

  async function remove() {
    if (!family) return;
    setSaving(true);
    try {
      const used = await whereUsed(family.key, catalog);
      if (used.length) return setError(`Can't delete ${family.display_name} while it's used by ${used.join(', ')}. Take it off those first.`);
      if (!confirm(`Delete ${family.display_name}? This can't be undone. People who already have it keep it.`)) return;
      const { error } = await supabase.from('content_families').delete().eq('key', family.key);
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
        title={family?.display_name ?? 'New movement'}
        closeIcon="back"
        onClose={() => leave('/exercises')}
        actionLabel={saving ? 'Saving…' : 'Save'}
        actionDisabled={saving || !changed || !form.display_name.trim()}
        onAction={save}
      />
      <div className="flex-1 overflow-y-auto px-4 pb-16 pt-2">
        <div className="mx-auto flex max-w-xl flex-col gap-6">
          {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-[15px] text-red-600">{error}</p>}

          {form.muscle_group_raw && <div className="grid place-items-center"><GroupCrop group={form.muscle_group_raw} muscles={catalog.muscles} size={128} /></div>}

          <Section title="Name" note="A movement is a group of similar exercises: the different ways to do it, like Incline Press with a barbell, dumbbells or a machine.">
            <RowGroup>
              <TextRow label="Name" value={form.display_name} placeholder="Incline Press" onChange={(display_name) => put({ display_name })} strong />
              <SelectRow
                title="Muscle group"
                value={form.muscle_group_raw ?? ''}
                options={[...(start.muscle_group_raw ? [] : [{ value: '', label: 'None' }]), ...GROUP_ORDER.map((g) => ({ value: g, label: cap(g) }))]}
                onChange={(g) => put({ muscle_group_raw: g || null })}
              />
            </RowGroup>
          </Section>

          <RowGroup>
            <SwitchRow title="In the app" subtitle="Turn it off and new accounts don't get it. People who have it keep it." value={form.enabled} onChange={(enabled) => put({ enabled })} />
          </RowGroup>

          {family && (
            <Section title={`Exercises ${members.length}`} note={family.includes ? `Only for slots: it takes any exercise in ${family.includes.map((k) => catalog.familiesByKey.get(k)?.display_name ?? k).join(', ')}.` : members.length ? 'To add or remove one, change the movement on that exercise.' : null}>
              <ExerciseCards exercises={members} catalog={catalog} onOpen={(id) => leave(`/exercises/${id}`)} />
            </Section>
          )}

          {family && <RowGroup><Row title="Delete movement" destructive chevron={false} onPress={() => !saving && remove()} /></RowGroup>}
        </div>
      </div>
    </div>
  );
}
