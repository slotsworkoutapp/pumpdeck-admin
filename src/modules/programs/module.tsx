import type { AdminModule } from '../types';
import ProgramPage from './ProgramPage';
import ProgramSettings from './ProgramSettings';
import ProgramsList from './ProgramsList';

export const programsModule: AdminModule = {
  id: 'programs',
  label: 'Programs',
  icon: <CalendarIcon />,
  routes: [
    { element: <ProgramsList /> },
    { path: 'new', element: <ProgramSettings /> },
    { path: ':key/settings', element: <ProgramSettings /> },
    { path: ':key/:minutes/:goal', element: <ProgramPage /> },
  ],
};

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8}>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 9h18M8 3v4M16 3v4" strokeLinecap="round" />
    </svg>
  );
}
