import { Children, isValidElement, useEffect, type ReactNode } from 'react';

// The Slots app's own parts, for pages that should look like the app: the
// sheet's top bar, rows on one grey card, tiles two across. Sizes follow
// slots-app/src/components/ui (17 body, 15 small, 13 notes; 20px corners).

const PATHS = {
  close: 'M6 6l12 12M18 6 6 18',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  video: 'M4 7h10a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM15 11l6-3.5v9L15 13',
  photo: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3 16l5-5 4 4 3-3 6 6',
  swap: 'M4 9h13l-3.5-3.5M20 15H7l3.5 3.5',
  dumbbell: 'M4 9v6M7 7v10M17 7v10M20 9v6M7 12h10',
  timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 2M9.5 2h5',
  route: 'M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7',
  flame: 'M12 21c3.9 0 6.5-2.6 6.5-6.2 0-4.3-3.6-5.6-4-10.8-3 1.2-4.5 4-4.2 6.8-1-.4-1.7-1.3-1.9-2.5-1.8 1.7-2.9 3.9-2.9 6.5C5.5 18.4 8.1 21 12 21z',
  stretch: 'M7 6.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM7 9v7h7l6 1M7 11l6 2 5-2M4 20h16',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.5 4.5',
  edit: 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z',
  repeat: 'M4 11V9a3 3 0 0 1 3-3h12l-3-3M20 13v2a3 3 0 0 1-3 3H5l3 3',
};
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18, width = 2, className = '' }: { name: IconName; size?: number; width?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}

/** A round ✕ or ‹, the title in the middle, and the main action as a blue pill. */
export function SheetBar({
  title,
  onClose,
  closeIcon = 'close',
  actionLabel,
  onAction,
  actionDisabled,
}: {
  title: string;
  onClose: () => void;
  closeIcon?: 'close' | 'back';
  actionLabel?: string;
  onAction?: () => void;
  actionDisabled?: boolean;
}) {
  return (
    <div className="relative flex shrink-0 items-center justify-between px-4 pb-2 pt-4">
      <h1 className="pointer-events-none absolute inset-x-28 truncate text-center text-[17px] font-semibold">{title}</h1>
      <button
        type="button"
        onClick={onClose}
        aria-label={closeIcon === 'back' ? 'Back' : 'Cancel'}
        className="grid size-11 place-items-center rounded-full border border-slate-200 bg-white hover:bg-slate-100"
      >
        <Icon name={closeIcon} size={20} />
      </button>
      {actionLabel && (
        <button
          type="button"
          onClick={onAction}
          disabled={actionDisabled}
          className="h-11 rounded-full bg-accent px-5 text-[17px] font-semibold text-ink hover:bg-accent-pressed disabled:bg-slate-100 disabled:text-slate-400"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/** A page that slides in from the right over this one. ✕, Escape or a click outside closes it. */
export function SidePanel({ title, onClose, actionLabel, children }: { title: string; onClose: () => void; actionLabel?: string; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/30" onClick={onClose}>
      <div role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()} className="slide-in flex h-full w-full max-w-[440px] flex-col bg-white">
        <SheetBar title={title} onClose={onClose} actionLabel={actionLabel} onAction={onClose} />
        {children}
      </div>
    </div>
  );
}

/** A titled block of the page, with a note or an error under it. */
export function Section({ title, note, children }: { title: string; note?: string | null; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-[15px] font-semibold text-slate-500">{title}</h2>
      {children}
      {note && <p className="text-[13px] leading-[18px] text-slate-500">{note}</p>}
    </section>
  );
}

/** Rows on one grey card, with thin lines between. */
export function RowGroup({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-[20px] bg-slate-100">
      {Children.toArray(children).filter(isValidElement).map((row, i) => (
        <div key={i}>
          {i > 0 && <div className="ml-4 h-px bg-slate-300/60" />}
          {row}
        </div>
      ))}
    </div>
  );
}

export function Row({
  title,
  subtitle,
  leading,
  trailing,
  onPress,
  chevron = !!onPress,
  destructive,
}: {
  title: string;
  subtitle?: string | null;
  leading?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  destructive?: boolean;
}) {
  const body = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className={`block text-[17px] leading-[23px] ${destructive ? 'text-red-600' : ''}`}>{title}</span>
        {subtitle && <span className="line-clamp-2 text-[15px] leading-5 text-slate-500">{subtitle}</span>}
      </span>
      {trailing}
      {chevron && <Icon name="next" size={15} width={2.5} className="text-slate-400" />}
    </>
  );
  const cls = 'flex min-h-[52px] w-full items-center gap-3 px-4 py-3 text-left';
  return onPress ? (
    <button type="button" onClick={onPress} className={`${cls} hover:bg-slate-200/60`}>{body}</button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** What a row says on its right: the answer, or "Select" (amber while it's needed). */
export function RowValue({ value, required }: { value?: string | null; required?: boolean }) {
  if (value) return <span className="max-w-[60%] truncate text-[17px] text-slate-500">{value}</span>;
  return required ? (
    <span className="text-[17px] font-semibold text-amber-500">Select</span>
  ) : (
    <span className="text-[17px] text-slate-400">Select (optional)</span>
  );
}

/** Words typed straight into a row. */
export function TextRow({ label, value, placeholder, onChange, strong, type = 'text' }: { label: string; value: string; placeholder: string; onChange: (v: string) => void; strong?: boolean; type?: 'text' | 'email' }) {
  return (
    <input
      type={type}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`min-h-[52px] w-full bg-transparent px-4 text-[17px] outline-none placeholder:font-normal placeholder:text-slate-400 focus:bg-selected ${strong ? 'font-semibold' : ''}`}
    />
  );
}

/** A row whose answer is picked from the browser's own menu. */
export function SelectRow({ title, value, options, onChange }: { title: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <label className="relative flex min-h-[52px] items-center gap-3 px-4 hover:bg-slate-200/60">
      <span className="flex-1 text-[17px]">{title}</span>
      <select
        aria-label={title}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="cursor-pointer appearance-none bg-transparent py-3 pr-6 text-right text-[17px] text-slate-500 outline-none [text-align-last:right] focus-visible:text-accent-text"
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <Icon name="next" size={13} width={2.5} className="pointer-events-none absolute right-4 rotate-90 text-slate-400" />
    </label>
  );
}

export function SwitchRow({ title, subtitle, value, onChange }: { title: string; subtitle?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-[52px] cursor-pointer items-center gap-3 px-4 py-3">
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] leading-[23px]">{title}</span>
        {subtitle && <span className="block text-[13px] leading-[18px] text-slate-500">{subtitle}</span>}
      </span>
      <input type="checkbox" role="switch" checked={value} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span className="h-[30px] w-[50px] shrink-0 rounded-full bg-slate-300 p-0.5 transition-colors after:block after:size-[26px] after:rounded-full after:bg-white after:transition-transform peer-checked:bg-accent peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-accent-text" />
    </label>
  );
}

/** Something to pick, two across: grey, or pale blue with a blue edge and a tick. */
export function Tile({ picture, name, note, on, disabled, onPress }: { picture: ReactNode; name: string; note?: string | null; on: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      disabled={disabled}
      onClick={onPress}
      className={`flex min-h-[56px] items-center gap-2 rounded-[14px] border-[1.5px] py-2 pl-2 pr-3 text-left disabled:opacity-50 ${
        on ? 'border-accent bg-selected' : 'border-transparent bg-slate-100 enabled:hover:bg-slate-200'
      }`}
    >
      {picture}
      <span className="min-w-0 flex-1 text-[15px] leading-5">
        {name}
        {note && <span className="block text-xs text-slate-500">{note}</span>}
      </span>
      <span className="w-3.5 shrink-0 text-accent-text">{on && <Icon name="check" size={14} width={3} />}</span>
    </button>
  );
}

export function EquipmentPicture({ value, size }: { value: string; size: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-full border border-slate-200 bg-white" style={{ width: size, height: size }}>
      {value === 'other' ? (
        <span className="text-xs font-semibold">•••</span>
      ) : (
        <img src={`/equipment/${value}.png`} alt="" className="object-contain" style={{ width: size * 0.68, height: size * 0.68 }} />
      )}
    </span>
  );
}
