import { Loader } from '@/components/foundation/loader';
import { AppText } from '@/components/foundation/app-text';
import { iconSizes, spacing } from '@/hooks/useAppTheme';
import { RemoteData } from '@liftlog/models/remote';
import { useTranslate } from '@tolgee/react';
import { ReactNode } from 'react';
import { View } from 'react-native';
import { NativeIcon } from '@/components/foundation/native-icon';
import ErrorIcon from '@expo/material-symbols/error.xml';
import { NativeButton } from '@/components/foundation/native-button';

interface RemoteProps<T> {
  value: RemoteData<T>;
  retry?: () => void;
  success: (value: T) => ReactNode;
  loading?: () => ReactNode;
  notAsked?: () => ReactNode;
  error?: (err: unknown) => ReactNode;
}
export function Remote<T>(props: RemoteProps<T>) {
  const { t } = useTranslate();
  const { success, retry } = props;
  let { error, loading, notAsked } = props;
  loading ??= () => <Loader />;
  notAsked ??= loading;
  error ??= (value) => (
    <View style={{ alignItems: 'center', gap: spacing[4] }}>
      <NativeIcon icon={ErrorIcon} systemImage="exclamationmark.circle" size={iconSizes.xxLarge} />
      <View style={{ justifyContent: 'center' }}>
        <AppText variant="bodyLarge" style={{ textAlign: 'center' }}>
          {typeof value === 'string' ? value : t('generic.unknown_error.message')}
        </AppText>
        {retry ? <NativeButton variant="text" label={t('generic.retry.button')} onPress={retry} /> : undefined}
      </View>
    </View>
  );
  return props.value.match({
    notAsked,
    loading,
    error,
    success,
  });
}
