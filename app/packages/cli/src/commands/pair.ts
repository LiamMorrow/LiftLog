import type { BackendHeader } from '@liftlog/models/backend';
import { HubConnectionFactory } from '@liftlog/sync/api/hub-connection-factory';
import type { DeviceSyncHostState } from '@liftlog/sync/device-sync/host';
import { DeviceSyncHubConnection } from '@liftlog/sync/device-sync/hub-connection';
import { confirmPairingConnection, createPairing } from '@liftlog/sync/device-sync/pairing';
import { toPairingUrl } from '@liftlog/sync/pairing-link';
import { LogLevel } from '@microsoft/signalr';
import { hostname } from 'node:os';
import { createInterface } from 'node:readline/promises';
import { toString as toQrCode } from 'qrcode';
import { writeDeviceSyncBackend } from '../backend';
import { CliError } from '../cli-error';
import { getDatabasePath } from '../data-directory';
import { openDatabase } from '../database';
import { pairingErrorText } from '../pairing-error-text';
import { SyncDevice } from '../sync-device';

export interface PairOptions {
  deviceName: string | undefined;
  backendUrl: string | undefined;
  backendHeaders: BackendHeader[];
}

export async function pair({ deviceName, backendUrl, backendHeaders }: PairOptions) {
  if (!process.stdin.isTTY) {
    throw new CliError('Pairing requires an interactive terminal.');
  }
  const { db, close } = await openDatabase(getDatabasePath());
  try {
    await cancelUnfinishedPairing(new SyncDevice(db, { retriesTasks: false }));
    writeDeviceSyncBackend(db, backendUrl, backendHeaders);
    await pairDevice(new SyncDevice(db, { retriesTasks: true }), deviceName ?? `LiftLog CLI on ${hostname()}`);
  } finally {
    close();
  }
}

async function cancelUnfinishedPairing(device: SyncDevice) {
  const { identity, pairingState } = device.host.state.get();
  if (identity && pairingState.type === 'not-pairing') {
    throw new CliError(`This computer already syncs as "${identity.name}".`);
  }
  await createPairing().cancelPairing(device.host);
  await device.finishTasks();
}

async function pairDevice(device: SyncDevice, deviceName: string) {
  const { host, backend } = device;
  const pairing = createPairing();
  const cancellation = new AbortController();
  const cancel = () => cancellation.abort();
  const hubConnection = new DeviceSyncHubConnection(new HubConnectionFactory(LogLevel.None), {
    connected: () => host.tasks.fetchInbox(),
    messageReceived: (message) => device.receiveMessage(message),
  });
  process.on('SIGINT', cancel);

  try {
    await pairing.startListening(host, { deviceName, keepsWorkouts: false });
    const { identity, pairingState } = host.state.get();
    if (!identity || pairingState.type !== 'listening') {
      throw toPairingError(host.state.get());
    }
    hubConnection.setTarget({ backend, identity });
    await showCode(
      toPairingUrl({
        deviceSyncId: identity.deviceSyncId,
        publicKey: pairingState.rsaKeyPair.publicKey,
        backendUrl: backend.isBuiltIn ? undefined : backend.url,
        syncsFeed: false,
      }),
    );

    const invited = await device.waitForState(
      (state) => state.pairingState.type !== 'listening' || state.pairingError !== undefined,
      cancellation.signal,
    );
    if (invited.pairingState.type !== 'receiving-initial-sync') {
      throw toPairingError(invited);
    }
    const originalDeviceName = invited.receivers[invited.pairingState.senderDeviceSyncId]?.name;
    if (!(await confirmConnection(device, `${originalDeviceName}`, deviceName, cancellation.signal))) {
      throw new CliError('Pairing was cancelled.');
    }

    confirmPairingConnection(host);
    device.onStateChange(() => showProgress(host.state.get()));
    const paired = await device.waitForState(
      (state) => state.pairingState.type === 'not-pairing' || state.pairingError !== undefined,
      cancellation.signal,
    );
    if (!paired.identity || paired.pairingError) {
      throw toPairingError(paired);
    }
    await device.finishTasks();
    console.log(`\nThis computer now syncs with ${originalDeviceName}.`);
    if (device.hasUnsentChanges) {
      console.log('Run the sync command to finish pairing on the other device.');
    }
  } catch (error) {
    if (host.state.get().pairingState.type !== 'not-pairing') {
      await pairing.cancelPairing(host);
    }
    throw cancellation.signal.aborted ? new CliError('Pairing was cancelled.') : error;
  } finally {
    process.off('SIGINT', cancel);
    device.stopRetrying();
    hubConnection.setTarget(undefined);
  }
}

async function showCode(pairingUrl: string) {
  console.log('On the device that has your data, open the camera app and scan this code.\n');
  console.log(await toQrCode(pairingUrl, { type: 'terminal', small: true, errorCorrectionLevel: 'L' }));
  console.log(`${pairingUrl}\n`);
}

/** Someone else who sees the code can also send an invite, but then the user's device doesn't show this computer. */
async function confirmConnection(
  device: SyncDevice,
  originalDeviceName: string,
  deviceName: string,
  signal: AbortSignal,
): Promise<boolean> {
  const readline = createInterface({ input: process.stdin, output: process.stdout });
  readline.on('SIGINT', () => process.emit('SIGINT'));
  const stopped = new AbortController();
  const question = `Does ${originalDeviceName} show "${deviceName}" as connected? [y/N] `;
  try {
    return await Promise.race([
      readline
        .question(question, { signal: AbortSignal.any([signal, stopped.signal]) })
        .then((answer) => /^y(es)?$/i.test(answer.trim())),
      device
        .waitForState(
          ({ pairingState }) => pairingState.type === 'not-pairing',
          AbortSignal.any([signal, stopped.signal]),
        )
        .then((state) => Promise.reject(toPairingError(state))),
    ]);
  } finally {
    stopped.abort();
    readline.close();
  }
}

function showProgress({ pairingState, pairingProgress }: DeviceSyncHostState) {
  if (pairingState.type === 'receiving-initial-sync') {
    process.stdout.write(`\rReceiving data: ${Math.round(pairingProgress * 100)}%`);
  }
}

function toPairingError({ pairingError }: DeviceSyncHostState) {
  return new CliError(pairingError ? pairingErrorText[pairingError] : 'Pairing was cancelled.');
}
