import { AppText } from '@/components/foundation/app-text';
import { NativeIcon, NativeIconProps } from '@/components/foundation/native-icon';
import { iconSizes, spacing, useAppTheme } from '@/hooks/useAppTheme';
import { ReactNode } from 'react';
import { View } from 'react-native';

export function PairingStatus(
  props: Pick<NativeIconProps, 'icon' | 'systemImage'> & { title: string; body?: string; children?: ReactNode },
) {
  const { colors } = useAppTheme();
  return (
    <View style={{ alignItems: 'center', gap: spacing[8] }}>
      <NativeIcon
        icon={props.icon}
        systemImage={props.systemImage}
        size={iconSizes.illustration}
        color={colors.primary}
      />
      <View style={{ alignItems: 'center', gap: spacing[2] }}>
        <AppText variant="headlineSmall" style={{ textAlign: 'center' }}>
          {props.title}
        </AppText>
        {props.body ? (
          <AppText variant="bodyLarge" color="onSurfaceVariant" style={{ textAlign: 'center' }}>
            {props.body}
          </AppText>
        ) : undefined}
      </View>
      {props.children}
    </View>
  );
}
