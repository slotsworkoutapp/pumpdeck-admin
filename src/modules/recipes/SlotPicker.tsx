import { useState } from 'react';
import { Row, RowGroup, SidePanel, Tile } from '../../components/appUi';
import { GROUP_ORDER } from '../../lib/bodymap';
import type { Catalog } from '../../lib/content';
import { GROUP_LABEL } from '../../lib/coverage';
import { Segmented, SlotPicture } from './dayParts';

/** What a slot holds: exactly one of the two. */
export type Pick = { familyKey: string | null; muscleId: string | null };

/** Groups you can slot whole: legs and back stay out. */
const WHOLE = ['chest', 'shoulders', 'biceps', 'triceps', 'core', 'forearms'];

/** The page that slides in from the right to choose what a slot is. */
export default function SlotPicker({ title, catalog, current, variations, onPick, onClose }: { title: string; catalog: Catalog; current: Pick | null; /** Open on variations when there's nothing picked. */ variations?: boolean; onPick: (p: Pick) => void; onClose: () => void }) {
  const [tab, setTab] = useState<'muscle' | 'variation'>((current ? current.familyKey && !current.familyKey.startsWith('group.') : variations) ? 'variation' : 'muscle');
  const [search, setSearch] = useState('');

  const q = search.trim().toLowerCase();
  const families = catalog.families
    .filter((f) => f.enabled !== false && !f.key.startsWith('group.') && (!q || `${f.display_name} ${f.muscle_group_raw ?? ''}`.toLowerCase().includes(q)))
    // The broad ones first: Chest Press, then Flat, Incline and Decline.
    .sort((a, b) => Number(!!b.includes) - Number(!!a.includes) || a.display_name.localeCompare(b.display_name));

  return (
    <SidePanel title={title} onClose={onClose}>
        <div className="px-4 pb-3">
          <Segmented label="Kind of slot" value={tab} onChange={setTab} options={[{ value: 'muscle', label: 'Muscles' }, { value: 'variation', label: 'Variations' }]} />
        </div>
        <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-4 pb-12">
          {tab === 'muscle' ? (
            GROUP_ORDER.map((g) => (
              <section key={g} className="flex flex-col gap-2">
                <h2 className="text-[17px] font-semibold">{GROUP_LABEL[g]}</h2>
                <div className="grid grid-cols-2 gap-2">
                  {WHOLE.includes(g) && (
                    <Tile
                      picture={<SlotPicture muscleId={null} group={g} catalog={catalog} size={36} />}
                      name={`Any ${GROUP_LABEL[g].toLowerCase()}`}
                      on={current?.familyKey === `group.${g}`}
                      onPress={() => onPick({ familyKey: `group.${g}`, muscleId: null })}
                    />
                  )}
                  {catalog.muscles
                    .filter((m) => m.group_raw === g && m.enabled !== false)
                    .map((m) => (
                      <Tile
                        key={m.id}
                        picture={<SlotPicture muscleId={m.id} group={g} catalog={catalog} size={36} />}
                        name={m.name}
                        on={current?.muscleId === m.id}
                        onPress={() => onPick({ familyKey: null, muscleId: m.id })}
                      />
                    ))}
                </div>
              </section>
            ))
          ) : (
            <>
              <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search variations"
                aria-label="Search variations"
                className="rounded-2xl bg-slate-100 px-4 py-3 text-[17px] outline-none placeholder:text-slate-400 focus:ring-[1.5px] focus:ring-accent"
              />
              {GROUP_ORDER.map((g) => {
                const list = families.filter((f) => f.muscle_group_raw === g);
                return list.length ? (
                  <section key={g} className="flex flex-col gap-2">
                    <h2 className="text-[17px] font-semibold">{GROUP_LABEL[g]}</h2>
                    <RowGroup>
                      {list.map((f) => (
                        <Row key={f.key} title={f.display_name} subtitle={f.includes?.map((k) => catalog.familiesByKey.get(k)?.display_name ?? k).join(', ')} chevron={false} onPress={() => onPick({ familyKey: f.key, muscleId: null })} />
                      ))}
                    </RowGroup>
                  </section>
                ) : null;
              })}
              {families.length === 0 && <p className="text-[15px] text-slate-500">No variation matches “{search}”.</p>}
            </>
          )}
        </div>
    </SidePanel>
  );
}
