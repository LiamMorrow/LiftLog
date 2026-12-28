import { DeviceNameInput } from '@/components/device-sync/device-name-input';
import { PairingDone, PairingDoneActions } from '@/components/device-sync/pairing-done';
import { PairingErrorText } from '@/components/device-sync/pairing-error-text';
import { PairingProgress } from '@/components/device-sync/pairing-progress';
import { PairingStatus } from '@/components/device-sync/pairing-status';
import { useCancelPairingOnLeave } from '@/components/device-sync/use-cancel-pairing-on-leave';
import { renderFeedQrCode } from '@/components/feed/feed-qr-image';
import { PageActions } from '@/components/foundation/page-actions';
import { SegmentedGroup } from '@/components/foundation/segmented-list';
import { SegmentedListOption } from '@/components/foundation/segmented-list-option';
import { TitledSection } from '@/components/foundation/titled-section';
import { SettingsPage } from '@/components/layout/settings-page';
import { spacing, useAppTheme } from '@/hooks/useAppTheme';
import { useConfirm } from '@/hooks/useConfirm';
import { useAppSelector } from '@/store';
import { shareString } from '@/store/app';
import { cancelPairing, confirmPairingConnection, selectPairingUrl, showPairingCode } from '@/store/device-sync';
import { getDefaultDeviceName } from '@/utils/device-name';
import CheckIcon from '@expo/material-symbols/check.xml';
import CloseIcon from '@expo/material-symbols/close.xml';
import DevicesIcon from '@expo/material-symbols/devices.xml';
import QrCodeIcon from '@expo/material-symbols/qr_code_2.xml';
import ShareIcon from '@expo/material-symbols/share.xml';
import { useTranslate } from '@tolgee/react';
import { useKeepAwake } from 'expo-keep-awake';
import { useState } from 'react';
import { Image, useWindowDimensions } from 'react-native';
import { useDispatch } from 'react-redux';
import { match } from 'ts-pattern';

const MAX_CODE_WIDTH = 420;

export function NewDevicePairing() {
  const { t } = useTranslate();
  const pairingState = useAppSelector((x) => x.deviceSync.pairingState);
  const isPaired = useAppSelector((x) => !!x.deviceSync.identity);
  const [deviceName, setDeviceName] = useState(getDefaultDeviceName);
  const [keepsWorkouts, setKeepsWorkouts] = useState(true);

  const { caption, content, actions, centered } = match({ ...pairingState, isPaired })
    .with({ type: 'listening' }, () => ({
      caption: t('device_sync.code.body'),
      content: <PairingCode />,
      actions: <PairingCodeActions />,
      centered: false,
    }))
    .with({ type: 'receiving-initial-sync', isConnectionConfirmed: false }, ({ senderDeviceSyncId }) => ({
      caption: undefined,
      content: <CheckConnection senderDeviceSyncId={senderDeviceSyncId} />,
      actions: <CheckConnectionActions />,
      centered: true,
    }))
    .with({ type: 'receiving-initial-sync' }, ({ senderDeviceSyncId }) => ({
      caption: undefined,
      content: <ReceivingInitialSync senderDeviceSyncId={senderDeviceSyncId} />,
      actions: undefined,
      centered: true,
    }))
    .with({ type: 'not-pairing', isPaired: true }, () => ({
      caption: undefined,
      content: <PairingDone title={t('device_sync.received.title')} body={t('device_sync.received.body')} />,
      actions: <PairingDoneActions />,
      centered: true,
    }))
    .otherwise(() => ({
      caption: t('device_sync.new_device.body'),
      content: (
        <ShowCodeForm
          deviceName={deviceName}
          onChangeDeviceName={setDeviceName}
          keepsWorkouts={keepsWorkouts}
          onChangeKeepsWorkouts={setKeepsWorkouts}
        />
      ),
      actions: <ShowCodeActions deviceName={deviceName.trim()} keepsWorkouts={keepsWorkouts} />,
      centered: false,
    }));

  return (
    <SettingsPage title={t('device_sync.new_device.title')} caption={caption} actions={actions} centered={centered}>
      {content}
    </SettingsPage>
  );
}

function ShowCodeForm(props: {
  deviceName: string;
  onChangeDeviceName: (deviceName: string) => void;
  keepsWorkouts: boolean;
  onChangeKeepsWorkouts: (keepsWorkouts: boolean) => void;
}) {
  const { t } = useTranslate();
  useCancelPairingOnLeave('not-pairing');
  return (
    <>
      <DeviceNameInput value={props.deviceName} onChangeText={props.onChangeDeviceName} />
      <TitledSection title={t('device_sync.workouts.title')}>
        <SegmentedGroup>
          <SegmentedListOption
            testID="keepWorkouts"
            label={t('device_sync.workouts.keep.label')}
            supportingText={t('device_sync.workouts.keep.subtitle')}
            selected={props.keepsWorkouts}
            onPress={() => props.onChangeKeepsWorkouts(true)}
          />
          <SegmentedListOption
            testID="replaceWorkouts"
            label={t('device_sync.workouts.replace.label')}
            supportingText={t('device_sync.workouts.replace.subtitle')}
            selected={!props.keepsWorkouts}
            onPress={() => props.onChangeKeepsWorkouts(false)}
          />
        </SegmentedGroup>
      </TitledSection>
      <PairingErrorText />
    </>
  );
}

function ShowCodeActions({ deviceName, keepsWorkouts }: { deviceName: string; keepsWorkouts: boolean }) {
  const { t } = useTranslate();
  const dispatch = useDispatch();
  const confirm = useConfirm();
  const pairingError = useAppSelector((x) => x.deviceSync.pairingError);
  const [hasStarted, setHasStarted] = useState(false);
  const isStarting = hasStarted && !pairingError;

  const showCode = () =>
    confirm({
      title: t(keepsWorkouts ? 'device_sync.new_device.confirm_keep.title' : 'device_sync.new_device.confirm.title'),
      message: t(keepsWorkouts ? 'device_sync.new_device.confirm_keep.body' : 'device_sync.new_device.confirm.body'),
      okText: t('device_sync.new_device.confirm.button'),
      destructive: true,
      onOk: () => {
        setHasStarted(true);
        dispatch(showPairingCode({ deviceName, keepsWorkouts }));
      },
    });

  return (
    <PageActions
      primaryKind="commit"
      primary={{
        label: t('device_sync.new_device.show_code.button'),
        icon: QrCodeIcon,
        systemImage: 'qrcode',
        disabled: isStarting || !deviceName,
        onPress: showCode,
      }}
    />
  );
}

function PairingCode() {
  const { t } = useTranslate();
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const link = useAppSelector(selectPairingUrl);
  const name = useAppSelector((x) => x.deviceSync.identity?.name);
  useKeepAwake();
  useCancelPairingOnLeave('listening');

  const image =
    link &&
    renderFeedQrCode({
      link,
      name,
      caption: t('device_sync.code.caption'),
      themeColor: colors.primary,
      errorCorrectionLevel: 'M',
    });
  const displayWidth = Math.min(width - spacing.pageHorizontalMargin * 2, MAX_CODE_WIDTH);

  return (
    <>
      <PairingErrorText />
      {image ? (
        <Image
          testID="device-sync-pairing-code"
          source={{ uri: `data:image/png;base64,${image.encodeToBase64()}` }}
          style={{
            alignSelf: 'center',
            width: displayWidth,
            height: (displayWidth * image.height()) / image.width(),
            borderRadius: spacing[6],
          }}
        />
      ) : undefined}
    </>
  );
}

function PairingCodeActions() {
  const { t } = useTranslate();
  const dispatch = useDispatch();
  const link = useAppSelector(selectPairingUrl);

  return link ? (
    <PageActions
      primary={{
        label: t('generic.share.button'),
        icon: ShareIcon,
        systemImage: 'square.and.arrow.up',
        onPress: () => dispatch(shareString({ title: t('device_sync.title'), value: link })),
      }}
    />
  ) : undefined;
}

function CheckConnection({ senderDeviceSyncId }: { senderDeviceSyncId: string }) {
  const { t } = useTranslate();
  const sender = useAppSelector((x) => x.deviceSync.receivers[senderDeviceSyncId]?.name);
  const device = useAppSelector((x) => x.deviceSync.identity?.name);
  return (
    <PairingStatus
      icon={DevicesIcon}
      systemImage="ipad.and.iphone"
      title={t('device_sync.check_connection.title')}
      body={t('device_sync.check_connection.body', { sender, device })}
    />
  );
}

function CheckConnectionActions() {
  const { t } = useTranslate();
  const dispatch = useDispatch();
  return (
    <PageActions
      primaryKind="commit"
      primary={{
        label: t('device_sync.check_connection.yes.button'),
        icon: CheckIcon,
        systemImage: 'checkmark',
        onPress: () => dispatch(confirmPairingConnection()),
      }}
      secondary={[
        {
          label: t('device_sync.check_connection.no.button'),
          icon: CloseIcon,
          systemImage: 'xmark',
          onPress: () => dispatch(cancelPairing()),
        },
      ]}
    />
  );
}

function ReceivingInitialSync({ senderDeviceSyncId }: { senderDeviceSyncId: string }) {
  const { t } = useTranslate();
  const sender = useAppSelector((x) => x.deviceSync.receivers[senderDeviceSyncId]?.name);
  const progress = useAppSelector((x) => x.deviceSync.pairingProgress);
  const isSaving = progress >= 1;
  return (
    <PairingProgress
      title={t('device_sync.receiving.title', { sender })}
      body={t(isSaving ? 'device_sync.saving.body' : 'device_sync.receiving.body')}
      progress={isSaving ? undefined : progress}
    />
  );
}
