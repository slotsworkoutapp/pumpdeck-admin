import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { v5 as uuidv5 } from 'uuid';
import { supabase } from '../../lib/supabase';
import { useCatalog, type Catalog, type ContentMuscle } from '../../lib/content';
import { EquipmentPicture, Row, RowGroup, RowValue, Section, SheetBar, SwitchRow } from '../../components/appUi';
import { BodyCrop } from '../../components/BodyCrop';
import { REGION_LABEL, regionOf } from '../../lib/regions';
import { blank, cap, hasRest, isAnswered, isFiled, isMixed, isStretchy, kindLabel, membersOf, primariesOf, toRow, TYPES, type Form, type SetForm } from './editor/form';
import MediaBlock from './editor/MediaBlock';
import PickPages, { EQUIPMENT, Poster, type Page } from './editor/PickPages';
import { formatRest } from './editor/RestPicker';
import { useDemoMedia } from './editor/useDemoMedia';
import { usePosters } from './usePosters';

// New or edit exercise, laid out as the Slots app's own editor
// (slots-app/src/features/exercises/components/editor): the clip first, its
// name typed underneath, then rows that each open a pick page. The app's
// post, program and link parts are left out: a default exercise has none. The
// dashboard's own settings are the last card.

const NAMESPACE = '9e1b7c42-1f3a-4d58-9a2e-6c0b5d8f44a1'; // == SeedID namespace

export default function ExerciseEditor() {
  const { id } = useParams();
  const { catalog, error, loading } = useCatalog();
  if (loading) return <div className="p-8 text-slate-400">Loading…</div>;
  if (error || !catalog) return <div className="p-8 text-red-600">Couldn't load the catalog: {error}</div>;
  // The "new" route (path: 'new') has no `:id` param, so a missing id is new
  // too, else the insert sends a null primary key.
  if (!id || id === 'new') return <Editor key="new" id={null} initial={blank} catalog={catalog} />;
  const found = catalog.exercises.find((e) => e.id === id);
  if (!found) return <div className="p-8 text-slate-500">Exercise not found. It may have been deleted.</div>;
  const { id: _omit, ...initial } = found;
  return <Editor key={id} id={id} initial={{ ...initial, primary_groups_raw: initial.primary_groups_raw ?? [] }} catalog={catalog} />;
}

function Editor({ id, initial, catalog }: { id: string | null; initial: Form; catalog: Catalog }) {
  const isNew = id === null;
  const nav = useNavigate();
  const [form, setFormState] = useState(initial);
  const [touched, setTouched] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /// A variation taken off because the new main muscle isn't one it trains.
  const [cleared, setCleared] = useState<string | null>(null);
  const media = useDemoMedia(id);
  const posters = usePosters();

  const setForm: SetForm = (change) => {
    setTouched(true);
    setFormState(change);
  };
  const put = (change: Partial<Form>) => setForm((f) => ({ ...f, ...change }));

  // Closing the tab with unsaved changes asks first, as ✕ does.
  useEffect(() => {
    if (!touched) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [touched]);

  // Every "Select" has to be answered for NEW exercises only, so no untagged row
  // enters the catalog. Existing ones stay editable while tagging catches up.
  const ready = !!form.name.trim() && !media.loading && (isNew ? isAnswered(form) : touched);

  async function save() {
    setError(null);
    const rowId = id ?? uuidv5(form.name.trim(), NAMESPACE);
    // The id comes from the name, so a taken name would overwrite that exercise.
    if (isNew && catalog.exercises.some((e) => e.id === rowId)) {
      return setError(`There's already an exercise called "${form.name.trim()}".`);
    }
    setSaving(true);
    const { error } = await supabase.from('content_exercises').upsert({ id: rowId, ...toRow(form, isNew) });
    if (error) {
      setSaving(false);
      return setError(error.message);
    }
    try {
      await media.apply(rowId);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      // A new one now exists, so saving this page again would clash with it.
      if (!isNew) {
        setSaving(false);
        return setError(`The exercise saved, but its video didn't: ${why}`);
      }
      alert(`The exercise saved, but its video didn't: ${why}\n\nOpen it from the list to add the video again.`);
    }
    nav('/exercises');
  }

  async function del() {
    if (!confirm(`Delete "${initial.name}"? (Users who already have it keep their copy.)`)) return;
    setSaving(true);
    const { error } = await supabase.from('content_exercises').delete().eq('id', id);
    setSaving(false);
    if (error) setError(error.message);
    else nav('/exercises');
  }

  function openPage(p: Page) {
    if (p === 'primary') setCleared(null);
    setPage(p);
  }

  const stretchy = isStretchy(form);
  const cardio = form.type_raw === 'cardio';
  const muscles = (ids: string[]) => ids.map((x) => catalog.musclesById.get(x)).filter((m): m is ContentMuscle => !!m);
  const names = (list: { name: string }[]) => list.map((m) => m.name).join(', ');
  const primaries = muscles(primariesOf(form));
  const secondaries = muscles(form.secondary_muscle_ids);
  const region = regionOf(form.primary_groups_raw);
  const areaNames = region ? REGION_LABEL[region] : form.primary_groups_raw.map(cap).join(', ');
  const areaMuscles = catalog.muscles.filter((m) => form.primary_groups_raw.includes(m.group_raw));
  const taggedNames = [areaNames, ...secondaries.map((m) => m.name)].filter(Boolean).join(', ');
  const taggedMuscles = [...areaMuscles, ...secondaries];
  const family = form.movement_family_key;
  const members = family ? membersOf(catalog, family, id) : [];
  const needsHome = isNew && !isFiled(form);
  const equipment = EQUIPMENT.find(([v]) => v === form.equipment);

  return (
    <div className="relative mx-auto flex h-full max-w-[460px] flex-col overflow-hidden border-x border-slate-200 bg-white">
      {/* Out of reach while a pick page covers it. */}
      <div className="flex min-h-0 flex-1 flex-col" {...(page || saving ? { inert: '' } : {})}>
        <SheetBar
          title={isNew ? 'New Exercise' : 'Edit Exercise'}
          onClose={() => {
            if (!touched || confirm('Discard changes?')) nav('/exercises');
          }}
          actionLabel={saving ? 'Saving…' : 'Save'}
          onAction={save}
          actionDisabled={!ready || saving}
        />
        {error && <p role="alert" className="mx-4 mb-2 rounded-[14px] bg-red-50 px-4 py-3 text-[15px] text-red-600">{error}</p>}

        <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-4 pb-12 pt-2">
          <div className="flex flex-col gap-3">
            <MediaBlock media={media} onTouched={() => setTouched(true)} />
            <input
              value={form.name}
              onChange={(e) => put({ name: e.target.value })}
              placeholder="Exercise name"
              aria-label="Exercise name"
              maxLength={80}
              className="w-full py-1 text-[17px] font-semibold outline-none placeholder:text-amber-500"
            />
          </div>

          <Section title="How it's done">
            <RowGroup>
              <Row title="Logged as" trailing={<RowValue value={TYPES.find((t) => t.value === form.type_raw)?.label} required={isNew} />} onPress={() => openPage('type')} />
              <Row title="Used as" trailing={<RowValue value={kindLabel(form)} required={isNew} />} onPress={() => openPage('kind')} />
              <Row
                title="Equipment"
                trailing={
                  equipment ? (
                    <span className="flex items-center gap-2">
                      <EquipmentPicture value={equipment[0]} size={28} />
                      <span className="text-[17px] text-slate-500">{equipment[1]}</span>
                    </span>
                  ) : (
                    <RowValue required={isNew} />
                  )
                }
                onPress={() => openPage('equipment')}
              />
              {(!isNew || hasRest(form)) && (
                <Row
                  title="Rest"
                  trailing={<RowValue value={form.default_rest_seconds === null ? null : formatRest(form.default_rest_seconds)} required={isNew} />}
                  onPress={() => openPage('rest')}
                />
              )}
            </RowGroup>
          </Section>

          <Section
            title="Filed under"
            note={
              cleared && !family
                ? `${catalog.familiesByKey.get(cleared)?.display_name ?? cleared} isn't a ${primaries[0]?.name ?? 'muscle'} movement, so it was removed. Pick another, or leave it out.`
                : cardio
                  ? "Cardio isn't tied to a muscle. It's tracked by time and distance, and doesn't count toward muscle volume."
                  : null
            }
          >
            <RowGroup>
              {/* Cardio has no muscles, but a row that holds one still shows it. */}
              {!stretchy && (!cardio || primaries.length > 0) && (
                <Row
                  title="Primary muscle"
                  subtitle={names(primaries)}
                  trailing={primaries.length ? <MusclePictures muscles={primaries} /> : <RowValue required={needsHome} />}
                  onPress={() => openPage('primary')}
                />
              )}
              {!stretchy && (!cardio || secondaries.length > 0) && (
                <Row
                  title="Secondary muscles"
                  subtitle={names(secondaries)}
                  trailing={secondaries.length ? <MusclePictures muscles={secondaries} /> : <RowValue />}
                  onPress={() => openPage('secondary')}
                />
              )}
              {isMixed(form) && !cardio && (
                <Row
                  title={form.third_kind_raw ? 'Warms up and stretches' : form.also_kind_raw === 'warmup' ? 'Warms up' : 'Stretches'}
                  subtitle={areaNames}
                  trailing={region ? <MusclePicture muscles={areaMuscles} side="front" /> : areaNames ? <MusclePictures muscles={areaMuscles} /> : <RowValue />}
                  onPress={() => openPage('tagged')}
                />
              )}
              {stretchy && (
                <Row
                  title="Muscles"
                  subtitle={taggedNames}
                  trailing={region ? <MusclePicture muscles={taggedMuscles} side="front" /> : taggedNames ? <MusclePictures muscles={taggedMuscles} /> : <RowValue required={needsHome} />}
                  onPress={() => openPage('tagged')}
                />
              )}
              <Row
                title="Collection"
                subtitle={form.collection_id ? catalog.musclesById.get(form.collection_id)?.name : null}
                trailing={!form.collection_id && <RowValue required={needsHome} />}
                onPress={() => openPage('collection')}
              />
              {/* A variation is a version of ONE movement, a workout-set idea:
                  warm-ups and stretches are filed and slotted by group. */}
              {!stretchy && (!cardio || family) && (
                <Row
                  title="Movement"
                  subtitle={family ? (catalog.familiesByKey.get(family)?.display_name ?? family) : null}
                  trailing={
                    family ? (
                      <span className="flex">
                        {members.slice(0, 4).map((e) => (
                          <Poster key={e.id} url={posters.get(e.id)} className="-ml-1.5 size-7 rounded-full border-[1.5px] border-slate-100" />
                        ))}
                      </span>
                    ) : (
                      <RowValue />
                    )
                  }
                  onPress={() => openPage('variation')}
                />
              )}
            </RowGroup>
          </Section>

          <Section title="Notes">
            <textarea
              value={form.notes ?? ''}
              onChange={(e) => put({ notes: e.target.value })}
              placeholder="Setup, cues, seat height…"
              aria-label="Notes"
              className="min-h-[100px] rounded-2xl bg-slate-100 px-4 py-3.5 text-[17px] outline-none placeholder:text-slate-400 focus:ring-[1.5px] focus:ring-accent"
            />
          </Section>

          <Section title="Dashboard only" note="Changes are for new accounts. People who already have this exercise keep their copy.">
            <RowGroup>
              <SwitchRow title="In the app" subtitle="Off keeps it out of everyone's library" value={form.enabled} onChange={(v) => put({ enabled: v })} />
              {!isNew && <Row title="Delete exercise" destructive chevron={false} onPress={del} />}
            </RowGroup>
          </Section>
        </div>
      </div>

      {page && (
        <PickPages
          key={page}
          page={page}
          form={form}
          setForm={(change) => {
            const next = change(form);
            if (page === 'primary' && form.movement_family_key && !next.movement_family_key) setCleared(form.movement_family_key);
            setForm(change);
          }}
          catalog={catalog}
          posters={posters}
          exerciseId={id}
          onClosed={() => setPage(null)}
        />
      )}
    </div>
  );
}

/** Up to three muscles, each lit on a small white tile, overlapping a little. */
function MusclePictures({ muscles }: { muscles: ContentMuscle[] }) {
  return (
    <span className="flex">
      {muscles.slice(0, 3).map((m) => (
        <MusclePicture key={m.id} muscles={[m]} />
      ))}
    </span>
  );
}

const MusclePicture = ({ muscles, side }: { muscles: ContentMuscle[]; side?: 'front' }) => (
  <span className="-ml-1.5 overflow-hidden rounded-lg border border-slate-200 bg-white">
    <BodyCrop muscles={muscles} side={side} size={28} fill={0.72} />
  </span>
);
