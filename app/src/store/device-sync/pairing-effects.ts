import type { Services } from '@/services';
import {
  cancelPairing,
  confirmPairingConnection,
  deviceSyncReceiverGone,
  selectUsesPairingLinkBackend,
  sendPairInvite,
  showPairingCode,
} from '@/store/device-sync';
import { createDeviceSyncHost } from '@/store/device-sync/device-sync-host';
import type { AddEffectFn, AppDispatch, RootState } from '@/store/store';
import * as protocol from '@liftlog/sync/device-sync/pairing';
import { forgetReceiver } from '@liftlog/sync/device-sync/stop-syncing';

export interface DeviceSyncContext {
  dispatch: AppDispatch;
  getState: () => RootState;
  extra: Services;
}

export function addPairingEffects(addEffect: AddEffectFn) {
  const pairing = protocol.createPairing();

  addEffect(showPairingCode, async ({ payload }, context) => {
    if (context.getState().deviceSync.isHydrated) {
      await pairing.startListening(createDeviceSyncHost(context), payload);
    }
  });

  addEffect(sendPairInvite, async ({ payload }, context) => {
    const state = context.getState();
    if (state.deviceSync.isHydrated) {
      const usesSameBackend = selectUsesPairingLinkBackend(state, payload.link);
      await pairing.sendPairInvite(createDeviceSyncHost(context), { ...payload, usesSameBackend });
    }
  });

  addEffect(confirmPairingConnection, (_, context) => protocol.confirmPairingConnection(createDeviceSyncHost(context)));

  addEffect(cancelPairing, (_, context) => pairing.cancelPairing(createDeviceSyncHost(context)));

  addEffect(deviceSyncReceiverGone, ({ payload: { deviceSyncId } }, context) =>
    forgetReceiver(createDeviceSyncHost(context), deviceSyncId),
  );
}
