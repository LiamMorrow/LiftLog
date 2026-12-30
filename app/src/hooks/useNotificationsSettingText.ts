import { useTranslate } from '@tolgee/react';
import { Platform } from 'react-native';

/** On Android the setting also covers the notification that follows the whole workout. */
export function useNotificationsSettingText() {
  const { t } = useTranslate();
  return Platform.OS === 'android'
    ? { label: t('workout.notifications.title'), supportingText: t('workout.notifications.subtitle') }
    : { label: t('rest.notifications.title'), supportingText: t('rest.notifications.subtitle') };
}
