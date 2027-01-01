import { RootState } from '@/store';
import { convert, OffsetDateTime } from '@js-joda/core';
import { Dispatch } from '@reduxjs/toolkit';
import { TolgeeInstance } from '@tolgee/react';
import {
  cancelScheduledNotificationAsync,
  requestPermissionsAsync,
  SchedulableTriggerInputTypes,
  scheduleNotificationAsync,
  setNotificationHandler,
  dismissNotificationAsync,
} from 'expo-notifications';

setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const nextSetNotificationIdentifier = '1000';
export class NotificationService {
  private queue: Promise<void> = Promise.resolve();

  constructor(
    readonly getState: () => RootState,
    readonly dispatch: Dispatch,
    readonly tolgee: TolgeeInstance,
  ) {}

  async requestPermission(): Promise<void> {
    await requestPermissionsAsync();
  }

  scheduleNextSetNotification(time: OffsetDateTime) {
    return this.enqueue(async () => {
      await this.clear();
      await requestPermissionsAsync();
      await scheduleNotificationAsync({
        content: {
          title: this.tolgee.t('rest.notifications.rest_over.title'),
          body: this.tolgee.t('rest.notifications.rest_over.body'),
          sound: true,
        },
        trigger: {
          type: SchedulableTriggerInputTypes.DATE,
          date: convert(time.toInstant()).toDate(),
        },
        identifier: nextSetNotificationIdentifier,
      });
    });
  }

  clearSetTimerNotification() {
    return this.enqueue(() => this.clear());
  }

  private async clear() {
    await cancelScheduledNotificationAsync(nextSetNotificationIdentifier);
    await dismissNotificationAsync(nextSetNotificationIdentifier);
  }

  private enqueue(op: () => Promise<void>): Promise<void> {
    const result = this.queue.then(op);
    this.queue = result.catch(() => {});
    return result;
  }
}
