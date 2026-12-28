import { useConfirm } from '@/hooks/useConfirm';
import { useAppSelector } from '@/store';
import { openUrl } from '@/utils/open-url';
import { useTranslate } from '@tolgee/react';
import { useEffect, useEffectEvent } from 'react';
import { Platform } from 'react-native';

const storeUrl = Platform.select({
  ios: 'https://apps.apple.com/app/id6467372581',
  default: 'https://play.google.com/store/apps/details?id=com.limajuice.liftlog',
});

/** Asks the user to update LiftLog when another device sends changes that this version can't read. */
export function useDeviceSyncUpdatePrompt() {
  const { t } = useTranslate();
  const confirm = useConfirm();
  const isUpdateRequired = useAppSelector(
    ({ deviceSync: { pairingError, pairingState } }) =>
      pairingError === 'update-required' && pairingState.type === 'not-pairing',
  );
  const askToUpdate = useEffectEvent(() =>
    confirm({
      title: t('device_sync.error.update_required.title'),
      message: t('device_sync.error.update_required.body'),
      okText: t('generic.update.button'),
      cancelText: t('generic.not_now.button'),
      onOk: () => openUrl(storeUrl),
    }),
  );

  useEffect(() => {
    if (isUpdateRequired) {
      askToUpdate();
    }
  }, [isUpdateRequired]);
}
