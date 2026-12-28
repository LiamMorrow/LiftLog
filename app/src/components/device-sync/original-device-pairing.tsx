import { DeviceNameInput } from '@/components/device-sync/device-name-input';
import { PairingDone, PairingDoneActions } from '@/components/device-sync/pairing-done';
import { PairingErrorText } from '@/components/device-sync/pairing-error-text';
import { PairingProgress } from '@/components/device-sync/pairing-progress';
import { PairingStatus } from '@/components/device-sync/pairing-status';
import { useCancelPairingOnLeave } from '@/components/device-sync/use-cancel-pairing-on-leave';
import { useLeavePairing } from '@/components/device-sync/use-leave-pairing';
import { AppText } from '@/components/foundation/app-text';
import EmptyInfo from '@/components/foundation/empty-info';
import { Loader } from '@/components/foundation/loader';
import { PageActions } from '@/components/foundation/page-actions';
import { SettingsPage } from '@/components/layout/settings-page';
import { useAppSelector } from '@/store';
import { selectUsesPairingLinkBackend, sendPairInvite } from '@/store/device-sync';
import type { PairingState } from '@liftlog/sync/device-sync/host';
import { getDefaultDeviceName } from '@/utils/device-name';
import { PairingLink } from '@liftlog/sync/pairing-link';
import CloseIcon from '@expo/material-symbols/close.xml';
import DevicesIcon from '@expo/material-symbols/devices.xml';
import { useTranslate } from '@tolgee/react';
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { match, P } from 'ts-pattern';

export function OriginalDevicePairing({ link }: { link: PairingLink | undefined }) {
  const { t } = useTranslate();
  const isHydrated = useAppSelector((x) => x.deviceSync.isHydrated);
  const savedPairingState = useAppSelector((x) => x.deviceSync.pairingState);
  const isWaitingForAnotherDevice =
    savedPairingState.type === 'sending-initial-sync' &&
    !!savedPairingState.isSent &&
    !!link &&
    link.deviceSyncId !== savedPairingState.receiverDeviceSyncId;
  const pairingState: PairingState = isWaitingForAnotherDevice ? { type: 'not-pairing' } : savedPairingState;
  const usesSameBackend = useAppSelector((x) => !!link && selectUsesPairingLinkBackend(x, link));
  const [resumedDeviceSyncId] = useState(
    pairingState.type === 'sending-initial-sync' ? pairingState.receiverDeviceSyncId : undefined,
  );
  const pairedDevice = useAppSelector((x) => x.deviceSync.receivers[link?.deviceSyncId ?? resumedDeviceSyncId ?? '']);
  const [deviceName, setDeviceName] = useState(getDefaultDeviceName);

  const cannotPair = (message: string) => ({
    content: <EmptyInfo>{message}</EmptyInfo>,
    actions: <CannotPairActions />,
    centered: false,
  });
  const { content, actions, centered } = match({ isHydrated, pairingState, pairedDevice, link, usesSameBackend })
    .with({ isHydrated: false }, () => ({ content: <Loader />, actions: undefined, centered: false }))
    .with({ pairingState: { type: 'sending-initial-sync' } }, ({ pairingState: sendingState }) => ({
      content: (
        <SendingInitialSync
          receiverDeviceSyncId={sendingState.receiverDeviceSyncId}
          isConnected={sendingState.isConnected}
          isSent={!!sendingState.isSent}
        />
      ),
      actions: undefined,
      centered: true,
    }))
    .with({ pairingState: { type: P.union('listening', 'receiving-initial-sync') } }, () =>
      cannotPair(t('device_sync.pair.busy.body')),
    )
    .with({ pairedDevice: P.nonNullable }, ({ pairedDevice: { name: device, syncsFeed } }) => ({
      content: (
        <PairingDone
          title={t('device_sync.pair.done.title', { device })}
          body={t(syncsFeed ? 'device_sync.pair.done.body' : 'device_sync.pair.done_without_feed.body', { device })}
        />
      ),
      actions: <PairingDoneActions />,
      centered: true,
    }))
    .with({ link: undefined }, () => cannotPair(t('device_sync.pair.invalid.body')))
    .with({ usesSameBackend: false }, () => cannotPair(t('device_sync.error.different_backend.body')))
    .with({ link: P.nonNullable }, ({ link: pairingLink }) => ({
      content: (
        <ConfirmSend syncsFeed={pairingLink.syncsFeed} deviceName={deviceName} onChangeDeviceName={setDeviceName} />
      ),
      actions: <ConfirmSendActions link={pairingLink} deviceName={deviceName.trim()} />,
      centered: true,
    }))
    .exhaustive();

  return (
    <SettingsPage title={t('device_sync.pair.title')} actions={actions} centered={centered} modal avoidKeyboard>
      {content}
    </SettingsPage>
  );
}

function CannotPairActions() {
  const { t } = useTranslate();
  const leavePairing = useLeavePairing();
  return (
    <PageActions
      primaryKind="commit"
      primary={{
        label: t('generic.close.button'),
        icon: CloseIcon,
        systemImage: 'xmark',
        onPress: leavePairing,
      }}
    />
  );
}

function ConfirmSend(props: {
  syncsFeed: boolean;
  deviceName: string;
  onChangeDeviceName: (deviceName: string) => void;
}) {
  const { t } = useTranslate();
  const isRegistered = useAppSelector((x) => !!x.deviceSync.identity);
  useCancelPairingOnLeave('not-pairing');
  return (
    <>
      <PairingStatus
        icon={DevicesIcon}
        systemImage="ipad.and.iphone"
        title={t('device_sync.pair.confirm.title')}
        body={t(props.syncsFeed ? 'device_sync.pair.confirm.body' : 'device_sync.pair.confirm_without_feed.body')}
      >
        <AppText variant="bodyLarge" style={{ textAlign: 'center' }}>
          {t('device_sync.pair.confirm.warning')}
        </AppText>
      </PairingStatus>
      {isRegistered ? undefined : <DeviceNameInput value={props.deviceName} onChangeText={props.onChangeDeviceName} />}
      <PairingErrorText />
    </>
  );
}

function ConfirmSendActions({ link, deviceName }: { link: PairingLink; deviceName: string }) {
  const { t } = useTranslate();
  const dispatch = useDispatch();
  const leavePairing = useLeavePairing();
  const pairingError = useAppSelector((x) => x.deviceSync.pairingError);
  const [hasStarted, setHasStarted] = useState(false);
  const isStarting = hasStarted && !pairingError;
  return (
    <PageActions
      primaryKind="commit"
      primary={{
        label: t('device_sync.pair.confirm.button'),
        icon: DevicesIcon,
        systemImage: 'ipad.and.iphone',
        disabled: isStarting || !deviceName,
        onPress: () => {
          setHasStarted(true);
          dispatch(sendPairInvite({ link, deviceName }));
        },
      }}
      secondary={[
        {
          label: t('generic.cancel.button'),
          icon: CloseIcon,
          systemImage: 'xmark',
          onPress: leavePairing,
        },
      ]}
    />
  );
}

function SendingInitialSync(props: { receiverDeviceSyncId: string; isConnected: boolean; isSent: boolean }) {
  const { t } = useTranslate();
  const device = useAppSelector((x) => x.deviceSync.receivers[props.receiverDeviceSyncId]?.name);
  const progress = useAppSelector((x) => x.deviceSync.pairingProgress);
  return props.isConnected ? (
    <PairingProgress
      title={t('device_sync.pair.connected.title', { device })}
      body={t(props.isSent ? 'device_sync.pair.sent.body' : 'device_sync.pair.connected.body', { device })}
      progress={props.isSent ? undefined : progress}
    />
  ) : (
    <PairingProgress title={t('device_sync.pair.connecting.title')} />
  );
}
