import { LiftLog } from '@/gen/proto';
import { Session } from '@liftlog/models/session-models';
import { ProtobufToJsonV1Migrator } from '@/services/legacy-protobuf/protobuf-migrator';
import { fromJsonString, JsonString } from '@liftlog/models/storage/versions/latest';
import { AnyVersionSessionJSON } from '@liftlog/models/storage/versions/any';
import { sessionMigrations } from '@liftlog/models/storage/versions/migrations/session';
import { KeyValueStore } from '@/services/key-value-store';
import { Logger } from '@/services/logger';
import { copyLogs, showSnackbar } from '@/store/app';
import { selectPreferredWeightUnit } from '@/store/settings';
import { putStoredSession, setActiveSessionId, upsertStoredSessions } from '@/store/stored-sessions';
import { AppDispatch, RootState } from '@/store/store';
import { TolgeeInstance } from '@tolgee/react';

/**
 * Before the session table owned the in-progress workout, it lived in its own key-value file. This
 * lifts whatever is still there into the table and then removes the keys, so it runs at most once per
 * install. Delete once no supported version can still be carrying one.
 */
const storageKey = 'CurrentSessionStateV1';

export async function migrateLegacyCurrentSession(
  dispatch: AppDispatch,
  getState: () => RootState,
  keyValueStore: KeyValueStore,
  logger: Logger,
  tolgee: TolgeeInstance,
) {
  try {
    const version = await keyValueStore.getItem(`${storageKey}-Version`);
    const hasPayload = (await keyValueStore.getItem(storageKey)) !== null;
    if (version === null && !hasPayload) {
      return;
    }

    // Only v2 ever left the version key unwritten.
    const sessions = version === '3' ? await readV3Json(keyValueStore) : await readV2Proto(keyValueStore, getState);

    if (sessions.workoutSession) {
      dispatch(putStoredSession(sessions.workoutSession));
      dispatch(setActiveSessionId(sessions.workoutSession.id));
    }
    // An edit that was open when the app last closed. It shares its id with the row it came from, so
    // storing it preserves the user's work rather than duplicating it.
    if (sessions.historySession) {
      dispatch(upsertStoredSessions([sessions.historySession]));
    }

    await keyValueStore.removeItem(storageKey);
    await keyValueStore.removeItem(`${storageKey}-Version`);
  } catch (e) {
    logger.error('Failed to migrate the legacy current session', e);
    dispatch(
      showSnackbar({
        text: tolgee.t('workout.load_current_failed.message'),
        action: tolgee.t('settings.copy_logs.title'),
        dispatchAction: copyLogs(),
      }),
    );
  }
}

async function readV2Proto(keyValueStore: KeyValueStore, getState: () => RootState) {
  const bytes = (await keyValueStore.getItemBytes(storageKey)) ?? Uint8Array.from([]);
  const dao = LiftLog.Ui.Models.CurrentSessionStateDao.CurrentSessionStateDaoV2.decode(bytes);
  const preferredWeightUnit = selectPreferredWeightUnit(getState());
  const restore = (session: typeof dao.workoutSession) =>
    session
      ? Session.fromJSON(sessionMigrations.migrate(ProtobufToJsonV1Migrator.migrateSession(session))).withNoNilWeights(
          preferredWeightUnit,
        )
      : undefined;

  return {
    workoutSession: restore(dao.workoutSession),
    historySession: restore(dao.historySession),
  };
}

async function readV3Json(keyValueStore: KeyValueStore) {
  const json = (await keyValueStore.getItem(storageKey)) ?? 'null';
  const payload = fromJsonString(json as JsonString<AnyVersionSessionJSON | null>);

  return {
    workoutSession: payload ? Session.fromJSON(sessionMigrations.migrate(payload)) : undefined,
    historySession: undefined,
  };
}
