import { useConfirm } from '@/hooks/useConfirm';
import { Session } from '@liftlog/models/session-models';
import { useAppSelector } from '@/store';
import { selectSessionIdToRejoin } from '@/store/device-sync';
import { selectActiveSession } from '@/store/stored-sessions';
import { useTranslate } from '@tolgee/react';

/**
 * Asks before `newWorkout` replaces a different workout, which is either in progress on this device, or continues on
 * another device after the user left it on this device.
 */
export function useConfirmReplaceWorkout() {
  const { t } = useTranslate();
  const confirm = useConfirm();
  const activeSession = useAppSelector(selectActiveSession);
  const leftSessionId = useAppSelector(selectSessionIdToRejoin);

  return (newWorkout: Session, onConfirmed: () => void) => {
    if (activeSession && activeSession.id !== newWorkout.id) {
      confirm({
        title: t('workout.replace_current.confirm.title'),
        message: t('workout.replace_in_progress.confirm.body'),
        okText: t('generic.replace.button'),
        destructive: true,
        onOk: onConfirmed,
      });
    } else if (leftSessionId && leftSessionId !== newWorkout.id) {
      confirm({
        title: t('workout.replace_left.confirm.title'),
        message: t('workout.replace_left.confirm.body'),
        okText: t('workout.start.button'),
        onOk: onConfirmed,
      });
    } else {
      onConfirmed();
    }
  };
}
