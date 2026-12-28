import { showSnackbar } from '@/store/app';
import { importBackupData, importFromExternal, selectPreferredWeightUnit } from '@/store/settings';
import { AddEffectFn } from '@/store/store';
import { setStatsIsDirty } from '@/store/stats';
import { getExternalImporter } from '@/services/csv-import';
import { readExistingSessionIds } from '@liftlog/database/sessions';

export function addImportExternalEffects(addEffect: AddEffectFn) {
  addEffect(
    importFromExternal,
    async ({ payload: { format } }, { dispatch, getState, extra: { db, filePickerService, tolgee, logger } }) => {
      const file = await filePickerService.pickFile();
      if (!file) {
        return;
      }

      const defaultWeightUnit = selectPreferredWeightUnit(getState());

      try {
        const backupData = getExternalImporter(format)(file.bytes, { defaultWeightUnit });

        // Grouping-key session ids: skip any workout already present so re-importing
        // the same day (FitNotes) or date+Workout slot (StrongLifts) is a no-op.
        const existingIds = readExistingSessionIds(
          db,
          backupData.workouts.map((w) => w.id),
        );
        const newWorkouts = backupData.workouts.filter((w) => !existingIds.has(w.id));
        if (newWorkouts.length === 0) {
          dispatch(
            showSnackbar({
              text: tolgee.t('backup.import_from_other_apps.already_imported.message'),
            }),
          );
          return;
        }

        dispatch(
          importBackupData({
            workouts: newWorkouts,
            programs: backupData.programs,
            feed: backupData.feed,
            successMessage: tolgee.t('backup.import_from_other_apps.complete.message', {
              count: newWorkouts.length,
            }),
          }),
        );
        // History merge only: full restore via importBackupData leaves stats dirty handling unchanged.
        dispatch(setStatsIsDirty(true));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.warn('External import failed', { err, format });
        dispatch(
          showSnackbar({
            text: tolgee.t('backup.import_from_other_apps.failed.message', { error: message }),
          }),
        );
      }
    },
  );
}
