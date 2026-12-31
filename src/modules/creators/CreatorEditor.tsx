import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Row, RowGroup, Section, SheetBar, SwitchRow, TextRow } from '../../components/appUi';
import { useCreators, type Creator } from '../../lib/content';
import { supabase } from '../../lib/supabase';
import { Stepper } from '../programs/dayParts';

// Codes are compared uppercased with no spaces (as the app does when someone
// types one), so they're kept that way from the start.
const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

export default function CreatorEditor() {
  const { id } = useParams();
  const { creators, error } = useCreators();
  if (error) return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  if (!creators) return <div className="p-8 text-slate-400">Loading…</div>;
  // The "new" route has no `:id`.
  const creator = id ? creators.find((c) => c.id === id) : null;
  if (creator === undefined) return <div className="p-8 text-slate-500">This creator doesn't exist any more.</div>;
  return <Editor key={id ?? 'new'} creator={creator} />;
}

function Editor({ creator }: { creator: Creator | null }) {
  const nav = useNavigate();
  const [start] = useState(() => ({
    name: creator?.name ?? '',
    code: creator?.code ?? '',
    email: creator?.email ?? '',
    share: creator ? Math.round(creator.payout_rate * 100) : 30,
    active: creator?.active ?? true,
    notes: creator?.notes ?? '',
  }));
  const [form, setForm] = useState(start);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const put = (change: Partial<typeof form>) => setForm((f) => ({ ...f, ...change }));
  const changed = JSON.stringify(form) !== JSON.stringify(start);
  const ready = !!form.name.trim() && !!form.code;

  async function save() {
    const fields = {
      name: form.name.trim(),
      code: form.code,
      email: form.email.trim() || null,
      // Left as it was unless changed, so a rate like 12.5% isn't rounded.
      payout_rate: creator && form.share === start.share ? creator.payout_rate : form.share / 100,
      active: form.active,
      notes: form.notes.trim() || null,
    };
    setSaving(true);
    const { error } = creator ? await supabase.from('creators').update(fields).eq('id', creator.id) : await supabase.from('creators').insert(fields);
    setSaving(false);
    if (!error) nav('/creators');
    else setError(/creators_code_unique|duplicate key/i.test(error.message) ? `Another creator already has the code ${form.code}.` : `Couldn't save: ${error.message}`);
  }

  async function remove() {
    if (!creator || !confirm(`Delete ${creator.name}? Their numbers go from this page too. To end the deal but keep what they've earned, turn off Active instead.`)) return;
    setSaving(true);
    const { error } = await supabase.from('creators').delete().eq('id', creator.id);
    setSaving(false);
    if (error) setError(`Couldn't delete: ${error.message}`);
    else nav('/creators');
  }

  return (
    <div className="flex h-full flex-col">
      <SheetBar
        title={creator?.name ?? 'New creator'}
        closeIcon="back"
        onClose={() => (!changed || confirm('Discard changes?')) && nav('/creators')}
        actionLabel={saving ? 'Saving…' : 'Save'}
        actionDisabled={saving || !changed || !ready}
        onAction={save}
      />
      <div className="flex-1 overflow-y-auto px-4 pb-16 pt-2">
        <div className="mx-auto flex max-w-xl flex-col gap-6">
          {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-[15px] text-red-600">{error}</p>}

          <Section title="Who they are" note="Their email is for payouts and getting in touch. It's optional.">
            <RowGroup>
              <TextRow label="Name" value={form.name} placeholder="Name" onChange={(name) => put({ name })} strong />
              <TextRow label="Email" type="email" value={form.email} placeholder="Email" onChange={(email) => put({ email })} />
            </RowGroup>
          </Section>

          <Section title="Code" note="What people type in while setting up the app. Letters and numbers only.">
            <RowGroup>
              <TextRow label="Code" value={form.code} placeholder="ALEX" onChange={(code) => put({ code: normalizeCode(code) })} strong />
              <SwitchRow title="Active" subtitle="Turn it off and new signups stop earning them credit. Everyone from before still counts." value={form.active} onChange={(active) => put({ active })} />
            </RowGroup>
          </Section>

          <Section title="Pay" note="After Apple's cut, for each person who subscribes with their code.">
            <RowGroup>
              <Row title="Their share" trailing={<span className="flex items-center gap-2 text-[17px] text-slate-500"><Stepper label="percent" value={form.share} min={0} max={100} step={5} onChange={(share) => put({ share })} />%</span>} />
            </RowGroup>
          </Section>

          <Section title="Notes">
            <textarea
              value={form.notes}
              onChange={(e) => put({ notes: e.target.value })}
              placeholder="The deal, their channel, anything worth remembering"
              aria-label="Notes"
              className="min-h-[100px] rounded-2xl bg-slate-100 px-4 py-3.5 text-[17px] outline-none placeholder:text-slate-400 focus:ring-[1.5px] focus:ring-accent"
            />
          </Section>

          {creator && <RowGroup><Row title="Delete creator" destructive chevron={false} onPress={() => !saving && remove()} /></RowGroup>}
        </div>
      </div>
    </div>
  );
}
