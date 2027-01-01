import { AiChatServiceV2 } from '@/services/ai-chat-service-v2';
import { createApiClientOptions } from '@/services/api-client-options';
import { DeviceSyncApiService } from '@liftlog/sync/api/device-sync-api-service';
import { DeviceSyncEncryptionService } from '@liftlog/sync/device-sync-encryption-service';
import { DeviceSyncHubConnection } from '@liftlog/sync/device-sync/hub-connection';
import { DeviceSyncHubService } from '@/services/device-sync-hub-service';
import { EncryptionService } from '@liftlog/sync/encryption-service';
import { FeedApiService } from '@/services/feed-api';
import { FeedFollowService } from '@/services/feed-follow-service';
import { FeedHubService } from '@/services/feed-hub-service';
import { FeedIdentityService } from '@/services/feed-identity-service';
import { FeedInboxDecryptionService } from '@/services/feed-inbox-decryption-service';
import { FileExportService } from '@/services/file-export-service';
import { FilePickerService } from '@/services/file-picker-service';
import { HubConnectionFactory } from '@liftlog/sync/api/hub-connection-factory';
import { KeyValueStore } from '@/services/key-value-store';
import { Logger } from '@/services/logger';
import { NotificationService } from '@/services/notification-service';
import { PreferenceService } from '@/services/preference-service';
import { SessionService } from '@/services/session-service';
import { StringSharer } from '@/services/string-sharer';
import { getTolgee } from '@/services/tolgee';
import { WorkoutWorker } from '@/services/workout-worker';
import { RootState } from '@/store';
import { deviceSyncMessageReceived, fetchDeviceSyncInbox } from '@/store/device-sync';
import { feedHubConnected, inboxNudged, liveFrameEnded, liveFrameReceived } from '@/store/feed';
import { Store } from '@reduxjs/toolkit';
import { HealthExportService } from './health-export-service';
import { HealthExportService as HES } from './health-export-service-shared';
import { DatabaseMigrationService } from './database-migration-service';
import { ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { SQLiteDatabase } from 'expo-sqlite';
import { DatabaseImportService } from '@/services/database-import-service';
import * as Application from 'expo-application';
import { Platform } from 'react-native';

export type Services = ReturnType<typeof createServices>;

export function createServices(store: Store<RootState>, db: ExpoSQLiteDatabase, expoDb: SQLiteDatabase) {
  const logger = new Logger();
  logger.logAppStart(
    `LiftLog ${Application.nativeApplicationVersion ?? 'unknown'} (${Application.nativeBuildVersion ?? 'unknown'}) on ${Platform.OS} ${Platform.Version}`,
  );
  const keyValueStore = new KeyValueStore();
  const sessionService = new SessionService(db, store.getState);
  const preferenceService = new PreferenceService(keyValueStore);
  const tolgee = getTolgee(preferenceService);
  const notificationService = new NotificationService(store.getState, store.dispatch, tolgee);
  const encryptionService = new EncryptionService();
  const feedApiService = new FeedApiService(store.getState);
  const feedIdentityService = new FeedIdentityService(feedApiService, encryptionService);
  const feedInboxDecryptionService = new FeedInboxDecryptionService(encryptionService, feedApiService);
  const feedFollowService = new FeedFollowService(feedApiService, encryptionService);
  const deviceSyncApiService = new DeviceSyncApiService(createApiClientOptions(store.getState, 'deviceSync'));
  const deviceSyncEncryptionService = new DeviceSyncEncryptionService(encryptionService);
  const deviceSyncHubConnection = new DeviceSyncHubConnection(new HubConnectionFactory(), {
    connected: () => store.dispatch(fetchDeviceSyncInbox()),
    messageReceived: (message) => store.dispatch(deviceSyncMessageReceived(message)),
  });
  const deviceSyncHubService = new DeviceSyncHubService(deviceSyncHubConnection, store.getState);
  const stringSharer = new StringSharer();
  const fileExportService = new FileExportService(tolgee);
  const filePickerService = new FilePickerService();
  const feedHubService = new FeedHubService(new HubConnectionFactory(), store.getState);
  feedHubService.setListener({
    connected: () => store.dispatch(feedHubConnected()),
    liveFrame: (frame) => store.dispatch(liveFrameReceived(frame)),
    liveEnded: (userId, eventId) => store.dispatch(liveFrameEnded({ userId, eventId })),
    inboxNudge: () => store.dispatch(inboxNudged()),
  });
  const aiChatService = new AiChatServiceV2(new HubConnectionFactory(), store.getState, tolgee);
  const workoutWorkerService = new WorkoutWorker(store.dispatch, store.getState, tolgee);
  const healthExportService: HES = new HealthExportService();
  const databaseMigrationService = new DatabaseMigrationService(
    db,
    logger,
    new DatabaseImportService(db, keyValueStore, preferenceService),
  );

  return {
    logger,
    keyValueStore,
    sessionService,
    notificationService,
    encryptionService,
    feedFollowService,
    feedInboxDecryptionService,
    feedApiService,
    feedHubService,
    feedIdentityService,
    deviceSyncApiService,
    deviceSyncEncryptionService,
    deviceSyncHubService,
    healthExportService,
    stringSharer,
    fileExportService,
    filePickerService,
    preferenceService,
    aiChatService,
    workoutWorkerService,
    tolgee,
    db,
    expoDb,
    databaseMigrationService,
  };
}
