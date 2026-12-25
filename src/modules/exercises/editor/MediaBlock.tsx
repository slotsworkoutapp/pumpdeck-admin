import { useRef } from 'react';
import { Icon, type IconName } from '../../../components/appUi';
import type { DemoMedia } from './useDemoMedia';

/**
 * The top of the page, as the app's editor shows it: the clip edge to edge in
 * the feed's 3:4 shape, playing muted, with its small tiles underneath. Before
 * there is one, "Add a video".
 */
export default function MediaBlock({ media, onTouched }: { media: DemoMedia; onTouched: () => void }) {
  const videoInput = useRef<HTMLInputElement>(null);
  const posterInput = useRef<HTMLInputElement>(null);
  const pick = (use: (f: File) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so choosing the same file again still counts
    if (!file) return;
    use(file);
    onTouched();
  };

  return (
    <div className="flex flex-col gap-3">
      <input ref={videoInput} type="file" accept="video/*" className="hidden" onChange={pick(media.pickVideo)} />
      <input ref={posterInput} type="file" accept="image/*" className="hidden" onChange={pick(media.pickPoster)} />

      {media.loading ? (
        <div className="-mx-4 h-48 animate-pulse bg-slate-100" />
      ) : media.videoUrl ? (
        <>
          <video
            key={media.videoUrl}
            src={media.videoUrl}
            poster={media.posterUrl ?? undefined}
            autoPlay
            muted
            loop
            playsInline
            controls
            className="-mx-4 aspect-[3/4] w-[calc(100%+2rem)] max-w-none bg-slate-900 object-cover"
          />
          <div className="flex gap-2">
            <MediaTile label="Video" icon="video" onRemove={() => { media.removeVideo(); onTouched(); }}>
              <video src={media.videoUrl} muted playsInline preload="metadata" className="size-full object-cover" />
            </MediaTile>
            {media.posterUrl ? (
              <MediaTile label="Thumbnail" icon="photo" onRemove={() => { media.removePoster(); onTouched(); }}>
                <img src={media.posterUrl} alt="" className="size-full object-cover" />
              </MediaTile>
            ) : (
              <AddTile icon="plus" label="Thumbnail" onPress={() => posterInput.current?.click()} />
            )}
            <AddTile icon="swap" label="New video" onPress={() => videoInput.current?.click()} />
            {media.posterUrl && <AddTile icon="swap" label="New thumb" onPress={() => posterInput.current?.click()} />}
          </div>
        </>
      ) : (
        <button
          type="button"
          onClick={() => videoInput.current?.click()}
          className="-mx-4 flex h-48 flex-col items-center justify-center gap-2 bg-accent-tint px-6 hover:opacity-80"
        >
          <span className="mb-1 grid size-14 place-items-center rounded-full bg-accent">
            <Icon name="video" size={26} />
          </span>
          <span className="text-[17px] font-semibold text-accent-text">Add a video</span>
          <span className="text-[13px] text-slate-500">Everyone's copy of this exercise shows it.</span>
        </button>
      )}
      {media.loadError && <p className="text-[13px] text-red-600">Couldn't load its video: {media.loadError}</p>}
    </div>
  );
}

const TILE = 'relative h-[90px] w-[72px] shrink-0 overflow-hidden rounded-[14px]';

function AddTile({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <button type="button" onClick={onPress} className={`${TILE} flex flex-col items-center justify-center gap-1 bg-accent-tint text-xs text-accent-text hover:opacity-80`}>
      <Icon name={icon} size={20} />
      {label}
    </button>
  );
}

function MediaTile({ label, icon, onRemove, children }: { label: string; icon: IconName; onRemove: () => void; children: React.ReactNode }) {
  return (
    <div className={`${TILE} bg-slate-100`}>
      {children}
      <span title={label} className="absolute bottom-1.5 left-1.5 grid size-[22px] place-items-center rounded-full bg-ink/50 text-white">
        <Icon name={icon} size={12} />
      </span>
      <button type="button" onClick={onRemove} aria-label={`Remove ${label.toLowerCase()}`} className="absolute right-1.5 top-1.5 grid size-[22px] place-items-center rounded-full bg-ink/80 text-white hover:bg-ink">
        <Icon name="close" size={12} width={3} />
      </button>
    </div>
  );
}
