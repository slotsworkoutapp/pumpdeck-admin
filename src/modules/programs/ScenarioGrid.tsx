import { Link } from 'react-router-dom';
import { Icon } from '../../components/appUi';
import type { Scenario, Status } from './programs';

const LOOK: Record<Status | 'unsaved', { label: string; cls: string }> = {
  reviewed: { label: 'Reviewed', cls: 'bg-emerald-50 text-emerald-700' },
  open: { label: 'To review', cls: 'bg-slate-100 text-slate-500' },
  unsaved: { label: 'Not saved', cls: 'bg-amber-50 text-amber-700' },
  empty: { label: 'Empty day', cls: 'bg-amber-50 text-amber-700' },
};

export const programPath = (s: Scenario) => `/programs/${s.split.key}/${s.minutes}/${s.goal.goal_key}`;

/** A split's programs: a line per goal, 30, 45 and 60 minutes across. */
export function ScenarioGrid({ scenarios, statusOf }: { scenarios: Scenario[]; statusOf: (s: Scenario) => Status | 'unsaved' }) {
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
                  className={`flex flex-col rounded-[14px] border-[1.5px] px-3 py-2 ${cls} border-transparent hover:border-accent/60`}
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

/** The same on a program's own page, small enough to sit beside the rest: a tick once it's reviewed, a dot while it's not saved. */
export function ScenarioTabs({ scenarios, statusOf, activeId }: { scenarios: Scenario[]; statusOf: (s: Scenario) => Status | 'unsaved'; activeId: string }) {
  const goals = [...new Set(scenarios.map((s) => s.goal))];
  return (
    <div className="grid grid-cols-[auto_repeat(3,auto)] items-center gap-1.5">
      {goals.flatMap((goal) => [
        <span key={goal.goal_key} title={goal.display_name} className="pr-1 text-[13px] font-semibold text-slate-500">{goal.display_name.replace(/ \(.*/, '')}</span>,
        ...scenarios.filter((s) => s.goal === goal).map((s) => {
          const status = statusOf(s);
          const { label, cls } = LOOK[status];
          return (
            <Link
              key={s.id}
              to={programPath(s)}
              // These are tabs, so Back still means the list.
              replace
              aria-current={s.id === activeId ? 'page' : undefined}
              aria-label={`${s.minutes} minutes, ${label}`}
              title={label}
              className={`flex h-[34px] items-center justify-center gap-1 rounded-[10px] border-[1.5px] px-2.5 text-[13px] font-semibold tabular-nums ${cls} ${s.id === activeId ? 'border-accent text-ink' : 'border-transparent hover:border-accent/60'}`}
            >
              {status === 'reviewed' && <Icon name="check" size={11} width={3.5} />}
              {(status === 'unsaved' || status === 'empty') && <span className="size-1.5 rounded-full bg-amber-500" />}
              {s.minutes} min
            </Link>
          );
        }),
      ])}
    </div>
  );
}
