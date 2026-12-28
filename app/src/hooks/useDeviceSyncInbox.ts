import { useAppSelector } from '@/store';
import { autoFinishSyncedWorkout, fetchDeviceSyncInbox, selectCanReceiveDeviceSyncChanges } from '@/store/device-sync';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useDispatch } from 'react-redux';

/** Fetches changes from other devices when the app opens, and whenever the app returns to the foreground. */
export function useDeviceSyncInbox() {
  const dispatch = useDispatch();
  const canReceiveChanges = useAppSelector(selectCanReceiveDeviceSyncChanges);

  useEffect(() => {
    if (!canReceiveChanges) {
      return;
    }
    dispatch(fetchDeviceSyncInbox());
    dispatch(autoFinishSyncedWorkout());
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        dispatch(fetchDeviceSyncInbox());
      }
    });
    return () => subscription.remove();
  }, [dispatch, canReceiveChanges]);
}
