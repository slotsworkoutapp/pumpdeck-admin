import { Icon } from '../../components/appUi';
import type { AdminModule } from '../types';
import FilmingList from './FilmingList';
import VideoEditor from './VideoEditor';
import VideosBoard from './VideosBoard';

export const videosModule: AdminModule = {
  id: 'videos',
  label: 'Videos',
  icon: <Icon name="video" size={20} width={1.8} />,
  routes: [{ element: <VideosBoard /> }, { path: 'filming', element: <FilmingList /> }, { path: ':id', element: <VideoEditor /> }],
};
