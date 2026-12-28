import type { DeviceSyncReceiver } from '@liftlog/models/device-sync-models';

type Receivers = Record<string, DeviceSyncReceiver>;

export function withReceiver(receivers: Receivers, receiver: DeviceSyncReceiver): Receivers {
  return { ...receivers, [receiver.deviceSyncId]: receiver };
}

export function withoutReceiver(receivers: Receivers, deviceSyncId: string): Receivers {
  const { [deviceSyncId]: _, ...remainingReceivers } = receivers;
  return remainingReceivers;
}

export function isFeedOnAnotherDevice(receivers: Record<string, DeviceSyncReceiver>): boolean {
  return Object.values(receivers).some((x) => x.syncsFeed);
}
