import { ReportedBackendFeature } from '@liftlog/models/backend';
import { TranslationKey } from '@tolgee/react';

export const backendFeatureNameKey: Record<ReportedBackendFeature, TranslationKey> = {
  feed: 'backends.feature.feed',
  sharing: 'backends.feature.sharing',
  aiPlanner: 'backends.feature.ai_planner',
  backup: 'backends.feature.backup',
  deviceSync: 'backends.feature.device_sync',
};
