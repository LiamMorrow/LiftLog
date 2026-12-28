import type { SyncDevice } from '../sync-device';
import { withSyncedDevice } from '../synced-device';

export async function sync() {
  await withSyncedDevice((device) => {
    console.log(describeSync(device));
  });
}

export function describeSync({ otherDeviceNames, receivedChangeCount }: SyncDevice): string {
  const changes = receivedChangeCount === 1 ? '1 change' : `${receivedChangeCount} changes`;
  return `Synced with ${otherDeviceNames}. Received ${changes}.`;
}
