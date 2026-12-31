import type { AdminModule } from './types';
import { exercisesModule } from './exercises/module';
import { musclesModule } from './muscles/module';
import { variationsModule } from './variations/module';
import { programsModule } from './programs/module';
import { creatorsModule } from './creators/module';
import { moderationModule } from './moderation/module';
import { feedbackModule } from './feedback/module';
import { videosModule } from './videos/module';
import { landingModule } from './landing/module';

// The one place new sections are registered. Order = sidebar order.
export const modules: AdminModule[] = [
  exercisesModule,
  musclesModule,
  variationsModule,
  programsModule,
  videosModule,
  creatorsModule,
  moderationModule,
  feedbackModule,
  landingModule,
  // future: onboardingModule, notificationsModule, featureFlagsModule, …
];
