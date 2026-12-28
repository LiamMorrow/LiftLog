import SessionComponent from '@/components/workout/session-component';
import SessionMoreMenuComponent from '@/components/workout/session-more-menu-component';
import { getPostWorkoutHref } from '@/components/workout/post-workout';
import { useAppSelector } from '@/store';
import { leaveWorkout, selectIsWorkoutShared } from '@/store/device-sync';
import { selectSharingLive } from '@/store/feed';
import { useDispatch } from 'react-redux';
import { selectActiveSession, updateStoredSession } from '@/store/stored-sessions';
import { useFinishWorkout } from '@/hooks/useFinishWorkout';
import { useTranslate } from '@tolgee/react';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useRef } from 'react';
import { useKeepAwake } from 'expo-keep-awake';
import { useFeedHubLease } from '@/hooks/useFeedHubLease';
import { useConfirm } from '@/hooks/useConfirm';
import { getDeloadOptionsHref } from '@/components/workout/deload-options';
import { MenuItem } from '@/components/foundation/menu';
import LogoutIcon from '@expo/material-symbols/logout.xml';
import ArrowDownwardIcon from '@expo/material-symbols/arrow_downward.xml';

export default function Index() {
  const session = useAppSelector(selectActiveSession);
  const dispatch = useDispatch();
  const finishWorkout = useFinishWorkout(session?.id);
  const showPostWorkoutSummary = useAppSelector((x) => x.settings.showPostWorkoutSummary);
  const keepAwake = useAppSelector((x) => x.settings.keepScreenAwakeDuringWorkout);
  const sharingLive = useAppSelector(selectSharingLive);
  useFeedHubLease('trainer', sharingLive);
  const isWorkoutShared = useAppSelector(selectIsWorkoutShared);
  const { dismissTo, push } = useRouter();
  const { t } = useTranslate();
  const confirm = useConfirm();

  const isLeavingScreen = useRef(false);
  const hasSession = !!session;
  useFocusEffect(() => {
    if (!hasSession && !isLeavingScreen.current) {
      dismissTo('/');
    }
  });

  const save = (force = false) => {
    if (!session) {
      return;
    }
    if (!force && !session.isComplete) {
      confirm({
        title: t('workout.finish.confirm.title'),
        message: t('workout.finish.incomplete.body'),
        okText: t('generic.finish.button'),
        onOk: () => save(true),
      });
      return;
    }
    isLeavingScreen.current = true;
    const hasDiff = finishWorkout();
    dismissTo('/');
    if (showPostWorkoutSummary) {
      push(getPostWorkoutHref(session.id));
    }
    if (hasDiff) {
      push('/diff-save');
    }
  };
  const showBodyweight = useAppSelector((x) => x.settings.showBodyweight);

  // Finishing clears the active session while this screen is still mounted for the dismiss animation.
  if (!session) {
    return null;
  }

  const deloadItem: MenuItem = {
    label: t('workout.deload.button'),
    icon: ArrowDownwardIcon,
    systemImage: 'arrow.down',
    onPress: () => push(getDeloadOptionsHref(session.id)),
  };
  const leaveItem: MenuItem = {
    label: t('workout.leave.button'),
    icon: LogoutIcon,
    systemImage: 'rectangle.portrait.and.arrow.right',
    onPress: () => {
      isLeavingScreen.current = true;
      dispatch(leaveWorkout());
      dismissTo('/');
    },
  };

  return (
    <>
      {keepAwake && <KeepAwake />}
      <Stack.Screen
        options={{
          title: session.blueprint.name,
          headerTitleAlign: 'left',
        }}
      />
      <SessionMoreMenuComponent
        session={session}
        isActiveWorkout
        save={save}
        additionalItems={[...(session.deload ? [] : [deloadItem]), ...(isWorkoutShared ? [leaveItem] : [])]}
      />
      <SessionComponent
        session={session}
        updateSession={(update) => dispatch(updateStoredSession({ sessionId: session.id, update }))}
        isActiveWorkout
        showBodyweight={showBodyweight}
        openPostWorkoutSummary={() => push(getPostWorkoutHref(session.id))}
      />
    </>
  );
}

/**
 * Allows us to conditionally keep the screen awake, as we cannot use hooks conditionally
 */
function KeepAwake() {
  useKeepAwake();
  return <></>;
}
