import { AppText } from '@/components/foundation/app-text';
import { IndeterminateProgress } from '@/components/foundation/indeterminate-progress';
import { NativeButton } from '@/components/foundation/native-button';
import { ProgressBar } from '@/components/foundation/progress-bar';
import { PairingErrorText } from '@/components/device-sync/pairing-error-text';
import { PairingStatus } from '@/components/device-sync/pairing-status';
import { spacing } from '@/hooks/useAppTheme';
import { cancelPairing } from '@/store/device-sync';
import DevicesIcon from '@expo/material-symbols/devices.xml';
import { useTranslate } from '@tolgee/react';
import { useKeepAwake } from 'expo-keep-awake';
import { View } from 'react-native';
import { useDispatch } from 'react-redux';

export function PairingProgress(props: { title: string; body?: string; progress?: number }) {
  const { t } = useTranslate();
  const dispatch = useDispatch();
  useKeepAwake();
  return (
    <PairingStatus icon={DevicesIcon} systemImage="ipad.and.iphone" title={props.title} body={props.body}>
      <View style={{ width: '100%', alignItems: 'center', gap: spacing[4] }}>
        {props.progress === undefined ? (
          <IndeterminateProgress />
        ) : (
          <View style={{ width: '100%', alignItems: 'center', gap: spacing[2] }}>
            <ProgressBar progress={props.progress} />
            <AppText variant="labelLarge" color="onSurfaceVariant">
              {props.progress.toLocaleString(undefined, { style: 'percent' })}
            </AppText>
          </View>
        )}
        <PairingErrorText />
        <NativeButton variant="outlined" label={t('generic.cancel.button')} onPress={() => dispatch(cancelPairing())} />
      </View>
    </PairingStatus>
  );
}
