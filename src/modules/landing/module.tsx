import type { AdminModule } from '../types';
import LandingPhotos from './LandingPhotos';

export const landingModule: AdminModule = {
  id: 'landing',
  label: 'Landing',
  icon: <PhotoIcon />,
  routes: [{ element: <LandingPhotos /> }],
};

function PhotoIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M3 16l4.5-4.5a2 2 0 0 1 2.8 0L15 16" />
      <circle cx="15.5" cy="9" r="1.4" />
    </svg>
  );
}
