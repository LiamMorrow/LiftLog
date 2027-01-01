import { RootState } from '@/store';
import { OffsetDateTime } from '@js-joda/core';
import { Dispatch } from '@reduxjs/toolkit';
import { TolgeeInstance } from '@tolgee/react';
import { PermissionsAndroid } from 'react-native';

/**
 * Android shows its notifications through WorkoutWorker, and only needs this service to ask for permission.
 * expo-notifications is not linked on Android, and can only be imported from .ios.ts files.
 */
export class NotificationService {
  constructor(
    readonly getState: () => RootState,
    readonly dispatch: Dispatch,
    readonly tolgee: TolgeeInstance,
  ) {}

  async requestPermission(): Promise<void> {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }

  async scheduleNextSetNotification(_time: OffsetDateTime) {}

  async clearSetTimerNotification() {}
}
