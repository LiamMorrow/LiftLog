import type { Database } from '@liftlog/database/database';
import { CliError } from './cli-error';
import { withDatabase } from './database';
import { pairingErrorText } from './pairing-error-text';
import { SyncDevice } from './sync-device';

/** Syncs with the other devices before calling `run`. */
export async function withSyncedDevice<T>(run: (device: SyncDevice, db: Database) => T | Promise<T>): Promise<T> {
  return withDatabase(async (db) => {
    const device = new SyncDevice(db, { retriesTasks: false });
    await syncDevice(device);
    return run(device, db);
  });
}

/** Syncs before calling `run`. If the sync fails, `run` gets the copy on this computer. */
export async function withLatestData<T>(warn: (message: string) => void, run: (db: Database) => T): Promise<T> {
  return withDatabase(async (db) => {
    try {
      await syncDevice(new SyncDevice(db, { retriesTasks: false }));
    } catch (error) {
      if (!(error instanceof CliError)) {
        throw error;
      }
      warn(`${error.message} The data may be out of date.`);
    }
    return run(db);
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

/** Returns the message, and what to do if the changes could not be sent. */
export async function sendChanges(device: SyncDevice, message: string): Promise<string> {
  await device.sendChanges();
  return device.hasUnsentChanges
    ? `${message} The other devices will get the changes the next time this computer syncs.`
    : message;
}
