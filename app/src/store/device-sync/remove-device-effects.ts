import { removeDevice, stopSyncingThisDevice } from '@/store/device-sync';
import { createDeviceSyncHost } from '@/store/device-sync/device-sync-host';
import type { AddEffectFn } from '@/store/store';
import * as protocol from '@liftlog/sync/device-sync/remove-device';

export function addRemoveDeviceEffects(addEffect: AddEffectFn) {
  addEffect(removeDevice, ({ payload: { deviceSyncId } }, context) =>
    protocol.removeDevice(createDeviceSyncHost(context), deviceSyncId),
  );

  addEffect(stopSyncingThisDevice, (_, context) => protocol.stopSyncingThisDevice(createDeviceSyncHost(context)));
}
