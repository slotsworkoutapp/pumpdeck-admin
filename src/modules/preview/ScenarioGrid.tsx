import { Link } from 'react-router-dom';
import { Icon } from '../../components/appUi';
import type { Scenario, Status } from './programs';

const LOOK: Record<Status | 'unsaved', { label: string; cls: string }> = {
  reviewed: { label: 'Reviewed', cls: 'bg-emerald-50 text-emerald-700' },
  ready: { label: 'Ready', cls: 'bg-accent-tint text-accent-text' },
  draft: { label: 'Draft', cls: 'bg-slate-100 text-slate-500' },
  edited: { label: 'Edited', cls: 'bg-amber-50 text-amber-700' },
  unsaved: { label: 'Not saved', cls: 'bg-amber-50 text-amber-700' },
  none: { label: 'Not yet', cls: 'bg-slate-100 text-slate-500' },
};

export const programPath = (s: Scenario) => `/preview/${s.split.key}/${s.minutes}/${s.goal.goal_key}`;

/** A split's programs: a line per goal, 30, 45 and 60 minutes across. */
export function ScenarioGrid({ scenarios, statusOf, activeId }: { scenarios: Scenario[]; statusOf: (s: Scenario) => Status | 'unsaved'; activeId?: string }) {
  const goals = [...new Set(scenarios.map((s) => s.goal))];
  return (
    <div className="flex flex-col gap-3">
      {goals.map((goal) => (
        <div key={goal.goal_key} className="flex flex-col gap-1.5">
          <span className="text-[13px] font-semibold text-slate-500">{goal.display_name}</span>
          <div className="grid grid-cols-3 gap-2">
            {scenarios.filter((s) => s.goal === goal).map((s) => {
              const status = statusOf(s);
              const { label, cls } = LOOK[status];
              return (
                <Link
                  key={s.id}
                  to={programPath(s)}
                  // On a program's own page these are tabs, so Back still means the list.
                  replace={!!activeId}
                  aria-current={s.id === activeId ? 'page' : undefined}
                  className={`flex flex-col rounded-[14px] border-[1.5px] px-3 py-2 ${cls} ${s.id === activeId ? 'border-accent' : 'border-transparent hover:border-accent/60'}`}
                >
                  <span className="text-[15px] font-semibold tabular-nums">{s.minutes} min</span>
                  <span className="flex items-center gap-1 text-[13px]">
                    {status === 'reviewed' && <Icon name="check" size={12} width={3} />}
                    {label}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
