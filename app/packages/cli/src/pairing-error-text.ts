import type { PairingError } from '@liftlog/sync/device-sync/host';

export const pairingErrorText: Record<PairingError, string> = {
  'server-unavailable': 'Could not reach the server. Check your connection and try again.',
  'different-backend': 'The other device uses a different backend for device sync.',
  'link-expired': 'This code has expired.',
  'cancelled-by-other-device': 'Pairing was cancelled on the other device.',
  'update-required': 'Another device uses a newer version of LiftLog. Run "npx @liftlog/cli@latest sync" to update.',
  'copy-failed': 'The data from the other device could not be saved.',
  'removed-by-other-device': 'This computer was removed from another device. Run the pair command to sync again.',
  'registration-expired': 'This computer has not synced for 90 days. Run the pair command to sync again.',
};
