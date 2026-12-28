import { useAppStore } from '@/store';
import { cancelPairing } from '@/store/device-sync';
import type { PairingState } from '@liftlog/sync/device-sync/host';
import { useEffect } from 'react';

/** Cancels pairing if the component unmounts while pairing is still in this state. */
export function useCancelPairingOnLeave(pairingStateType: PairingState['type']) {
  const store = useAppStore();
  useEffect(
    () => () => {
      if (store.getState().deviceSync.pairingState.type === pairingStateType) {
        store.dispatch(cancelPairing());
      }
    },
    [store, pairingStateType],
  );
}
