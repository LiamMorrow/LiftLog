import type { NativeIconProps } from '@/components/foundation/native-icon';
import { LinkChevron } from '@/components/foundation/link-chevron';
import { SegmentListFormElement } from '@/components/foundation/segmented-list';
import { AppText } from '@/components/foundation/app-text';
import { spacing, useAppTheme } from '@/hooks/useAppTheme';
import { ReactNode } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

export function SegmentedListLink(props: {
  label: ReactNode;
  supportingText?: ReactNode;
  value?: string;
  icon?: NativeIconProps['icon'];
  systemImage?: NativeIconProps['systemImage'];
  onPress: () => void;
  isSelected?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors } = useAppTheme();
  return (
    <SegmentListFormElement
      testID={props.testID}
      label={props.label}
      supportingText={props.supportingText}
      icon={props.icon}
      systemImage={props.systemImage}
      onPress={props.onPress}
      isSelected={props.isSelected}
      style={props.style}
      right={
        <View style={styles.right}>
          {props.value ? (
            <AppText variant="labelLarge" style={{ color: colors.onSurfaceVariant }}>
              {props.value}
            </AppText>
          ) : undefined}
          <LinkChevron />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
  },
});
