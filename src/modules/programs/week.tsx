// The week as the app draws it: Monday first, training days filled.
export const WEEKDAYS = [2, 3, 4, 5, 6, 7, 1]; // 1 = Sunday, as day_assignments stores them
export const WEEKDAY_NAME = ['', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const byWeekday = <T extends { weekday: number }>(a: T, b: T) => WEEKDAYS.indexOf(a.weekday) - WEEKDAYS.indexOf(b.weekday);

/** Seven circles. With `onPress`, each is a button. */
export function WeekStrip({ on, size, onPress }: { on: number[]; size: number; onPress?: (weekday: number) => void }) {
  return (
    <span className="flex justify-between gap-1.5">
      {WEEKDAYS.map((w) => {
        const training = on.includes(w);
        const cls = `grid shrink-0 place-items-center rounded-full font-semibold ${training ? 'bg-accent text-ink' : 'bg-slate-100 text-slate-500'}`;
        const style = { width: size, height: size, fontSize: Math.round(size * 0.38) };
        const letter = WEEKDAY_NAME[w][0];
        return onPress ? (
          <button
            key={w}
            type="button"
            aria-label={training ? `Go to ${WEEKDAY_NAME[w]}` : `Train on ${WEEKDAY_NAME[w]}`}
            onClick={() => onPress(w)}
            className={`${cls} ${training ? 'hover:bg-accent-pressed' : 'hover:bg-slate-200'}`}
            style={style}
          >
            {letter}
          </button>
        ) : (
          <span key={w} className={cls} style={style}>{letter}</span>
        );
      })}
    </span>
  );
}
