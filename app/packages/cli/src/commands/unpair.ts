import { stopSyncingThisDevice } from '@liftlog/sync/device-sync/remove-device';
import { CliError } from '../cli-error';
import { confirm } from '../confirm';
import { getDataDirectory } from '../data-directory';
import { withSyncedDevice } from '../synced-device';

export async function unpair({ yes }: { yes?: boolean }) {
  if (!yes && !process.stdin.isTTY) {
    throw new CliError('There is no terminal to confirm in. Add --yes to unpair this computer.');
  }
  await withSyncedDevice(async (device) => {
    if (!yes && !(await confirm(`Stop syncing this computer with ${device.otherDeviceNames}?`))) {
      console.log('Nothing was changed.');
      return;
    }
    await stopSyncingThisDevice(device.host);
    await device.finishTasks();
    console.log('This computer no longer syncs with your other devices.');
    console.log(`Your data is still in ${getDataDirectory()}. Delete that directory to remove the data.`);
  });
}
