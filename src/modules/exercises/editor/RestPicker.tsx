import { useRef } from 'react';
import { Icon } from '../../../components/appUi';

// The app's rest picker: the time big between − and +, a ruler you drag under
// it, and the usual times one tap away. With nothing chosen yet the ruler waits
// at 1:30, but only a tap or a drag chooses.

const STEP = 5; // seconds a tick
const MAX = 600;
const TICK = 10; // pixels a tick
const START = 90;
const QUICK = [30, 45, 60, 90, 120, 150, 180];

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function formatRest(s: number): string {
  if (s <= 0) return 'None';
  if (s < 60) return `${s}s`;
  return s % 60 === 0 ? `${s / 60} min` : clock(s);
}

export function RestPicker({ value, onChange }: { value: number | null; onChange: (s: number) => void }) {
  const at = value ?? START;
  const drag = useRef<{ x: number; from: number } | null>(null);
  const to = (s: number) => {
    const next = Math.min(MAX, Math.max(0, Math.round(s / STEP) * STEP));
    if (next !== at) onChange(next);
  };
  const ticks = Array.from({ length: MAX / STEP + 1 }, (_, i) => i);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 overflow-hidden rounded-[28px] bg-slate-100 py-3">
        <div className="flex items-center px-3">
          <StepButton icon="minus" label="5 seconds less" disabled={at <= 0} onPress={() => to(at - STEP)} />
          <div className="flex-1 text-center">
            <div className={`text-5xl font-bold leading-[56px] tabular-nums tracking-tight ${value === null ? 'text-slate-300' : ''}`}>{value === null ? '–:––' : clock(value)}</div>
            <div className="-mt-1 text-[15px] font-semibold text-slate-500">min</div>
          </div>
          <StepButton icon="plus" label="5 seconds more" disabled={at >= MAX} onPress={() => to(at + STEP)} />
        </div>
        <div
          role="slider"
          tabIndex={0}
          aria-label="Rest"
          aria-valuemin={0}
          aria-valuemax={MAX}
          aria-valuenow={at}
          aria-valuetext={value === null ? 'Not chosen' : formatRest(value)}
          onKeyDown={(e) => {
            const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? STEP : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -STEP : 0;
            if (!by) return;
            e.preventDefault();
            to(at + by);
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, from: at };
          }}
          onPointerMove={(e) => {
            if (drag.current) to(drag.current.from - ((e.clientX - drag.current.x) / TICK) * STEP);
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          className="relative h-[72px] cursor-grab touch-none select-none outline-none focus-visible:bg-slate-200/60 active:cursor-grabbing"
        >
          <div className="absolute left-1/2 top-0" style={{ transform: `translateX(${(-at / STEP) * TICK}px)` }}>
            {ticks.map((i) => (
              <div key={i} className="absolute top-0" style={{ left: i * TICK }}>
                {i % 6 === 0 && <span className="absolute left-0 -translate-x-1/2 text-xs tabular-nums text-slate-500">{clock(i * STEP)}</span>}
                <span
                  className={`absolute top-6 w-0.5 -translate-x-1/2 rounded-full bg-slate-400 ${i % 6 === 0 ? 'h-6' : i % 3 === 0 ? 'h-4 opacity-70' : 'h-2.5 opacity-45'}`}
                />
              </div>
            ))}
          </div>
          <span className="pointer-events-none absolute left-1/2 top-5 h-8 w-[3px] -translate-x-1/2 rounded-full bg-accent" />
          <span className="pointer-events-none absolute left-1/2 top-[58px] size-1.5 -translate-x-1/2 rounded-full bg-accent" />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {QUICK.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={value === s}
            onClick={() => onChange(s)}
            className={`rounded-full border-[1.5px] px-3 py-1.5 text-[15px] ${value === s ? 'border-accent bg-selected' : 'border-transparent bg-slate-100 hover:bg-slate-200'}`}
          >
            {formatRest(s)}
          </button>
        ))}
      </div>
    </div>
  );
}

function StepButton({ icon, label, disabled, onPress }: { icon: 'plus' | 'minus'; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onPress} className="grid size-[52px] place-items-center rounded-full bg-white text-accent-text hover:bg-slate-200 disabled:opacity-35">
      <Icon name={icon} size={20} width={2.5} />
    </button>
  );
}
