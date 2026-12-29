import SessionComponent from '@/components/workout/session-component';
import SessionMoreMenuComponent from '@/components/workout/session-more-menu-component';
import { flushTextButton } from '@/components/foundation/native-button/flush-text-button';
import { spacing } from '@/hooks/useAppTheme';
import { useAppSelector } from '@/store';
import { sessionFinished, updateStoredSession } from '@/store/stored-sessions';
import { useSession } from '@/hooks/useSession';
import { useFinishWorkout } from '@/hooks/useFinishWorkout';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import { Platform, View } from 'react-native';
import { useDispatch } from 'react-redux';
import { useOnDismiss } from '@/hooks/useOnDismiss';
import { useStartWorkoutWithConfirmation } from '@/hooks/useStartWorkoutWithConfirmation';
import { useTranslate } from '@tolgee/react';
import { useRef } from 'react';
import PlayCircle from '@expo/material-symbols/play_circle.xml';
import CalendarMonthIcon from '@expo/material-symbols/calendar_month.xml';
import ArrowDownwardIcon from '@expo/material-symbols/arrow_downward.xml';
import ArrowUpwardIcon from '@expo/material-symbols/arrow_upward.xml';
import { DatePicker } from '@/components/foundation/date-picker';
import { SegmentedGroup, SegmentListFormElement } from '@/components/foundation/segmented-list';

export default function HistoryEditPage() {
  const dispatch = useDispatch();
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const session = useSession(sessionId);
  const { dismissTo, push } = useRouter();
  const finishWorkout = useFinishWorkout(sessionId);

  // Resuming hands the session back to the workout in progress, so leaving this screen must not also
  // finish it - that would immediately clear it as the active workout again.
  const resumed = useRef(false);
  useOnDismiss(() => {
    if (!resumed.current) {
      dispatch(sessionFinished(sessionId));
    }
  });
  const { start: resume } = useStartWorkoutWithConfirmation({
    onStarted: () => {
      resumed.current = true;
      dismissTo('/history');
    },
  });

  const save = () => {
    const hasDiff = finishWorkout();
    dismissTo('/history');
    if (hasDiff) {
      push('/diff-save');
    }
  };
  const showBodyweight = useAppSelector((x) => x.settings.showBodyweight);
  const { t } = useTranslate();

  // The row is gone if it was deleted from under this screen.
  if (!session) {
    return null;
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: session.blueprint.name,
        }}
      />
      <SessionMoreMenuComponent
        session={session}
        save={save}
        additionalItems={[
          {
            label: t('workout.resume.button'),
            icon: PlayCircle,
            systemImage: 'play.circle',
            onPress: () => resume(session),
          },
          {
            label: session.deload ? t('workout.deload.mark_normal.button') : t('workout.deload.mark.button'),
            icon: session.deload ? ArrowUpwardIcon : ArrowDownwardIcon,
            systemImage: session.deload ? 'arrow.up' : 'arrow.down',
            onPress: () => dispatch(updateStoredSession({ sessionId, update: (s) => s.with({ deload: !s.deload }) })),
          },
        ]}
      />
      <SessionComponent
        session={session}
        updateSession={(update) => dispatch(updateStoredSession({ sessionId, update }))}
        showBodyweight={showBodyweight}
        header={
          <SegmentedGroup>
            <SegmentListFormElement
              icon={CalendarMonthIcon}
              systemImage="calendar"
              label={t('generic.date.label')}
              right={
                <View style={[flushTextButton(), Platform.OS === 'android' && { marginVertical: -spacing[3] }]}>
                  <DatePicker
                    testID="session-date-input"
                    value={session.date}
                    onChange={(date) =>
                      dispatch(updateStoredSession({ sessionId, update: (s) => s.withUpdatedDate(date) }))
                    }
                  />
                </View>
              }
            />
          </SegmentedGroup>
        }
      />
    </>
  );
}
