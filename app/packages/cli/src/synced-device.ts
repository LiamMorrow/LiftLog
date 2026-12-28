import type { Database } from '@liftlog/database/database';
import { CliError } from './cli-error';
import { withDatabase } from './database';
import { pairingErrorText } from './pairing-error-text';
import { SyncDevice } from './sync-device';

/** Syncs with the other devices before calling `run`. */
export async function withSyncedDevice(run: (device: SyncDevice, db: Database) => void | Promise<void>) {
  await withDatabase(async (db) => {
    const device = new SyncDevice(db, { retriesTasks: false });
    await syncDevice(device);
    await run(device, db);
  });
}

export async function syncDevice(device: SyncDevice) {
  const { identity, pairingState } = device.host.state.get();
  if (!identity || pairingState.type !== 'not-pairing') {
    throw new CliError('This computer is not paired. Run the pair command first.');
  }

  const result = await device.sync();
  const { identity: currentIdentity, pairingError } = device.host.state.get();
  if (pairingError) {
    throw new CliError(pairingErrorText[pairingError]);
  }
  if (!currentIdentity) {
    throw new CliError('There are no other devices left to sync with. Run the pair command to sync again.');
  }
  if (result !== 'fetched') {
    throw new CliError('Could not fetch changes from the server. Try again later.');
  }
  if (device.hasUnsentChanges) {
    throw new CliError('Some changes could not be sent. Run the sync command again to send them.');
  }
}

export async function sendAndReport(device: SyncDevice, message: string) {
  await device.sendChanges();
  console.log(device.hasUnsentChanges ? `${message} Run the sync command to send the changes.` : message);
}
