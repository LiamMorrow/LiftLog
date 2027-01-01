import NotificationsIcon from '@expo/material-symbols/notifications.xml';
import TimerIcon from '@expo/material-symbols/timer.xml';
import { RootState, useAppSelector } from '@/store';
import { broadcastWorkoutEvent } from '@/store/workout-worker';
import { workoutUpdatedEvent } from '@/store/workout-worker/helpers';
import { selectActiveSession } from '@/store/stored-sessions';
import { setRestNotifications, setRestTimersEnabled } from '@/store/settings';
import { useTranslate } from '@tolgee/react';
import { Platform } from 'react-native';
import { useDispatch } from 'react-redux';
import { usePreferredWeightUnit } from '@/hooks/usePreferredWeightUnit';
import { useNotificationsSettingText } from '@/hooks/useNotificationsSettingText';
import { FormPage } from '@/components/layout/form-page';
import { SegmentedListSwitch } from '@/components/foundation/segmented-list-switch';
import { SegmentedGroup } from '@/components/foundation/segmented-list';

export default function NotificationsPage() {
  const { t } = useTranslate();
  const settings = useAppSelector((state: RootState) => state.settings);
  const currentWorkout = useAppSelector(selectActiveSession);
  const preferredWeightUnit = usePreferredWeightUnit();
  const dispatch = useDispatch();
  const notificationsText = useNotificationsSettingText();
  return (
    <FormPage title={t('settings.notifications.title')} caption={t('settings.notifications.subtitle')}>
      <SegmentedGroup>
        <SegmentedListSwitch
          testID="setRestTimersEnabled"
          label={t('workout.rest_timers.label')}
          icon={TimerIcon}
          systemImage="timer"
          supportingText={t('workout.rest_timers.subtitle')}
          value={settings.restTimersEnabled}
          onValueChange={(value) => dispatch(setRestTimersEnabled(value))}
        />
        <SegmentedListSwitch
          {...notificationsText}
          disabled={Platform.OS === 'ios' && !settings.restTimersEnabled}
          icon={NotificationsIcon}
          systemImage="bell"
          value={settings.restNotifications}
          onValueChange={(value) => {
            dispatch(setRestNotifications(value));
            if (currentWorkout) {
              dispatch(
                broadcastWorkoutEvent({
                  type: value ? 'WorkoutStartedEvent' : 'WorkoutEndedEvent',
                }),
              );
              dispatch(
                broadcastWorkoutEvent(
                  workoutUpdatedEvent(currentWorkout, settings.restTimersEnabled, preferredWeightUnit),
                ),
              );
            }
          }}
        />
      </SegmentedGroup>
    </FormPage>
  );
}
