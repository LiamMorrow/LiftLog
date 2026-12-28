import { PairingErrorText } from '@/components/device-sync/pairing-error-text';
import { AppText } from '@/components/foundation/app-text';
import { NativeIconButton } from '@/components/foundation/native-icon-button';
import { SegmentedGroup, SegmentListFormElement } from '@/components/foundation/segmented-list';
import { SegmentedListLink } from '@/components/foundation/segmented-list-link';
import { SegmentedListSwitch } from '@/components/foundation/segmented-list-switch';
import { TitledSection } from '@/components/foundation/titled-section';
import { SettingsPage } from '@/components/layout/settings-page';
import { useConfirm } from '@/hooks/useConfirm';
import { useFormatDate } from '@/hooks/useFormatDate';
import { DeviceSyncReceiver } from '@liftlog/models/device-sync-models';
import { isFeedOnAnotherDevice } from '@liftlog/sync/device-sync/receivers';
import { useAppSelector } from '@/store';
import { removeDevice, selectCanRemoveDevices, stopSyncingThisDevice } from '@/store/device-sync';
import { setLiveSyncEnabled } from '@/store/settings';
import DeleteIcon from '@expo/material-symbols/delete.xml';
import QrCodeIcon from '@expo/material-symbols/qr_code_2.xml';
import SyncIcon from '@expo/material-symbols/sync.xml';
import { LocalDate, ZoneId } from '@js-joda/core';
import { useTranslate } from '@tolgee/react';
import { useRouter } from 'expo-router';
import { useDispatch } from 'react-redux';

export default function DeviceSyncPage() {
  const { t } = useTranslate();
  const { push } = useRouter();
  const formatDate = useFormatDate();
  const { identity, pairingState, pairingError, receivers } = useAppSelector((x) => x.deviceSync);
  const liveSyncEnabled = useAppSelector((x) => x.settings.liveSyncEnabled);
  const isPairing = pairingState.type !== 'not-pairing';
  const canRemoveDevices = useAppSelector(selectCanRemoveDevices);
  const dispatch = useDispatch();
  const confirm = useConfirm();
  const isErrorShown =
    pairingError === 'update-required' ||
    pairingError === 'removed-by-other-device' ||
    pairingError === 'registration-expired';

  const confirmRemove = ({ deviceSyncId, name, syncsFeed }: DeviceSyncReceiver) =>
    confirm({
      title: t('device_sync.remove.title', { device: name }),
      message: t(syncsFeed ? 'device_sync.remove.body' : 'device_sync.remove_without_feed.body', { device: name }),
      okText: t('generic.remove.button'),
      destructive: true,
      onOk: () => dispatch(removeDevice({ deviceSyncId })),
    });

  const confirmStop = () =>
    confirm({
      title: t('device_sync.stop.title'),
      message: t(isFeedOnAnotherDevice(receivers) ? 'device_sync.stop.body' : 'device_sync.stop_with_feed.body'),
      okText: t('device_sync.stop.confirm.button'),
      destructive: true,
      onOk: () => dispatch(stopSyncingThisDevice()),
    });

  return (
    <SettingsPage title={t('device_sync.title')} caption={t('device_sync.explanation')} docs="DeviceSyncGuide.md">
      {isErrorShown ? <PairingErrorText /> : undefined}

      {isPairing ? (
        <SegmentedGroup>
          <SegmentedListLink
            label={t('device_sync.in_progress.label')}
            icon={SyncIcon}
            systemImage="arrow.triangle.2.circlepath"
            onPress={() =>
              push(
                pairingState.type === 'sending-initial-sync' ? '/device-sync/pair' : '/settings/device-sync/new-device',
              )
            }
          />
        </SegmentedGroup>
      ) : undefined}

      {identity ? (
        <TitledSection title={t('device_sync.devices.title')}>
          <SegmentedGroup>
            <SegmentListFormElement label={identity.name} supportingText={t('device_sync.this_device.label')} />
            {Object.values(receivers).map((receiver) => (
              <SegmentListFormElement
                key={receiver.deviceSyncId}
                label={receiver.name}
                supportingText={t('device_sync.last_heard_from.label', {
                  date: formatDate(LocalDate.ofInstant(receiver.lastHeardFromAt, ZoneId.systemDefault()), {
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric',
                  }),
                })}
                action={
                  canRemoveDevices ? (
                    <NativeIconButton
                      icon={DeleteIcon}
                      systemImage="trash"
                      label={t('device_sync.remove.button', { device: receiver.name })}
                      onPress={() => confirmRemove(receiver)}
                    />
                  ) : undefined
                }
              />
            ))}
          </SegmentedGroup>
        </TitledSection>
      ) : undefined}

      {identity && !isPairing ? (
        <SegmentedGroup>
          <SegmentedListSwitch
            testID="setLiveSyncEnabled"
            label={t('device_sync.live_sync.label')}
            supportingText={t('device_sync.live_sync.subtitle')}
            icon={SyncIcon}
            systemImage="arrow.triangle.2.circlepath"
            value={liveSyncEnabled}
            onValueChange={(value) => dispatch(setLiveSyncEnabled(value))}
          />
        </SegmentedGroup>
      ) : undefined}

      {identity && !isPairing ? (
        <SegmentedGroup>
          <SegmentListFormElement label={t('device_sync.stop.button')} destructive onPress={confirmStop} />
        </SegmentedGroup>
      ) : undefined}

      {!identity && !isPairing ? (
        <SegmentedGroup>
          <SegmentedListLink
            label={t('device_sync.set_up.button')}
            supportingText={t('device_sync.set_up.subtitle')}
            icon={QrCodeIcon}
            systemImage="qrcode"
            onPress={() => push('/settings/device-sync/new-device')}
          />
        </SegmentedGroup>
      ) : undefined}

      <TitledSection title={t('device_sync.add_device.title')}>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {t('device_sync.add_device.body')}
        </AppText>
      </TitledSection>
    </SettingsPage>
  );
}
