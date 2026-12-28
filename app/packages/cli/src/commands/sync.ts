import { withSyncedDevice } from '../synced-device';

export async function sync() {
  await withSyncedDevice((device) => {
    const changes = device.receivedChangeCount === 1 ? '1 change' : `${device.receivedChangeCount} changes`;
    console.log(`Synced with ${device.otherDeviceNames}. Received ${changes}.`);
  });
}
