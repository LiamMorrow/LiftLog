import { AppText } from '@/components/foundation/app-text';
import { useAppSelector } from '@/store';
import type { PairingError } from '@liftlog/sync/device-sync/host';
import { TranslationKey, useTranslate } from '@tolgee/react';

const pairingErrorKeys: Record<PairingError, TranslationKey> = {
  'server-unavailable': 'device_sync.error.server_unavailable.body',
  'different-backend': 'device_sync.error.different_backend.body',
  'link-expired': 'device_sync.error.link_expired.body',
  'cancelled-by-other-device': 'device_sync.error.cancelled_by_other_device.body',
  'update-required': 'device_sync.error.update_required.body',
  'copy-failed': 'device_sync.error.copy_failed.body',
  'removed-by-other-device': 'device_sync.error.removed_by_other_device.body',
  'registration-expired': 'device_sync.error.registration_expired.body',
};

export function PairingErrorText() {
  const { t } = useTranslate();
  const pairingError = useAppSelector((x) => x.deviceSync.pairingError);
  return pairingError ? (
    <AppText variant="bodyMedium" color="error">
      {t(pairingErrorKeys[pairingError])}
    </AppText>
  ) : undefined;
}
