import { Link } from 'react-router-dom';
import { Icon } from '../../components/appUi';
import { useCatalog, useRecipes, useSplits, type Catalog, type ContentRecipe } from '../../lib/content';
import { LENGTHS, slotInfo, useDayPlans, type DayPlan } from '../../lib/dayPlans';
import { SlotPicture } from './dayParts';

/** Every kind of day, and which of its three lengths are finished. */
export default function DaysList() {
  const { recipes, error: e1 } = useRecipes();
  const { catalog, error: e2 } = useCatalog();
  const { splits, error: e3 } = useSplits();
  const { plans, error: e4 } = useDayPlans();
  const error = e1 ?? e2 ?? e3 ?? e4;
  if (error) return <div className="p-8 text-red-600">Failed to load: {error}</div>;
  if (!recipes || !catalog || !splits || !plans) return <div className="p-8 text-slate-400">Loading…</div>;

  const live = splits.filter((s) => s.enabled);
  const usedBy = (r: ContentRecipe) => live.filter((s) => s.day_assignments.some((d) => d.day_type === r.day_type)).length;
  const used = recipes.filter((r) => usedBy(r) > 0);
  const unused = recipes.filter((r) => usedBy(r) === 0);
  const total = used.length * LENGTHS.length;
  const done = plans.filter((p) => p.done && used.some((r) => r.day_type === p.day_type)).length;

  const grid = (list: ContentRecipe[]) => (
    <div className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3">
      {list.map((r) => (
        <DayCard key={r.id} recipe={r} splits={usedBy(r)} plans={plans.filter((p) => p.day_type === r.day_type)} catalog={catalog} />
      ))}
    </div>
  );

  return (
    <div className="@container mx-auto flex max-w-6xl flex-col gap-6 p-6 pb-16">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-9 tracking-tight">Days</h1>
          <p className="text-[15px] text-slate-500">Every split that has a day uses it, live in the app. Finishing one locks it.</p>
        </div>
        <Link to="/recipes/new" className="flex h-11 shrink-0 items-center gap-2 rounded-full bg-slate-900 px-5 text-[15px] font-semibold text-white hover:bg-slate-700">
          <Icon name="plus" size={16} width={2.5} /> New day
        </Link>
      </div>

      <div className="flex flex-col gap-2 rounded-[20px] bg-slate-100 p-4">
        <span className="text-[17px] font-semibold tabular-nums">{done} of {total} finished</span>
        <span className="h-2 overflow-hidden rounded-full bg-white">
          <span className="block h-full rounded-full bg-accent" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
        </span>
        <span className="text-[13px] text-slate-500">{used.length} kinds of day, each at 30, 45 and 60 minutes.</span>
      </div>

      {grid(used)}
      {unused.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[15px] font-semibold text-slate-500">Not in any split</h2>
          {grid(unused)}
        </section>
      )}
    </div>
  );
}

function DayCard({ recipe, splits, plans, catalog }: { recipe: ContentRecipe; splits: number; plans: DayPlan[]; catalog: Catalog }) {
  // The longest saved day shows the most; before one is saved, the recipe does.
  const longest = [...plans].sort((a, b) => b.minutes - a.minutes)[0];
  const slots = longest?.slots ?? recipe.slots.map((s) => ({ familyKey: s.family_key, muscleId: s.muscle_id }));
  const groups = [...new Set(slots.map((s) => slotInfo(s, catalog).group))].filter((g) => g !== null);
  return (
    <Link to={`/recipes/${recipe.id}`} className="flex flex-col gap-3 rounded-[20px] border border-slate-200 bg-white p-4 hover:border-accent">
      <span className="flex items-center gap-3">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[17px] font-semibold leading-[23px]">{recipe.display_name}</span>
          <span className="block text-[13px] text-slate-500">{splits ? `In ${splits} split${splits === 1 ? '' : 's'}` : 'No split has it'}</span>
        </span>
        <span className="flex">
          {groups.slice(0, 4).map((g) => (
            <span key={g} className="-ml-2">
              <SlotPicture muscleId={null} group={g} catalog={catalog} size={36} />
            </span>
          ))}
        </span>
      </span>
      <span className="grid grid-cols-3 gap-2">
        {LENGTHS.map((m) => {
          const plan = plans.find((p) => p.minutes === m);
          return (
            <span
              key={m}
              className={`flex flex-col rounded-[14px] px-3 py-2 ${plan?.done ? 'bg-emerald-50 text-emerald-700' : plan ? 'bg-accent-tint text-accent-text' : 'bg-slate-100 text-slate-500'}`}
            >
              <span className="text-[15px] font-semibold tabular-nums">{m} min</span>
              <span className="text-[13px]">{plan?.done ? 'Finished' : plan ? 'Draft' : 'Not started'}</span>
            </span>
          );
        })}
      </span>
    </Link>
  );
}
