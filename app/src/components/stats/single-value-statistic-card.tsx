import KeyboardArrowUpIcon from '@expo/material-symbols/keyboard_arrow_up.xml';
import KeyboardArrowDownIcon from '@expo/material-symbols/keyboard_arrow_down.xml';
import { NativeIcon } from '@/components/foundation/native-icon';
import { Card, CardContent } from '@/components/foundation/card';
import { spacing, useAppTheme } from '@/hooks/useAppTheme';
import { ReactNode } from 'react';
import { ImageSourcePropType, View } from 'react-native';
import { SFSymbol } from 'sf-symbols-typescript';
import { AppText } from '@/components/foundation/app-text';

export default function SingleValueStatisticCard(props: {
  title: string;
  value: string | ReactNode;
  icon: ImageSourcePropType;
  systemImage: SFSymbol;
  onPress?: () => void;
  isExpanded?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Card style={{ flex: 1 }} onPress={props.onPress}>
      <CardContent style={{ gap: spacing[1] }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing[2],
          }}
        >
          <NativeIcon icon={props.icon} systemImage={props.systemImage} size={16} color={colors.primary} />
          <AppText variant="labelLarge" numberOfLines={1} style={props.onPress ? { flex: 1 } : undefined}>
            {props.title}
          </AppText>
          {props.onPress ? (
            <NativeIcon
              icon={props.isExpanded ? KeyboardArrowUpIcon : KeyboardArrowDownIcon}
              systemImage={props.isExpanded ? 'chevron.up' : 'chevron.down'}
              size={20}
              color={colors.onSurfaceVariant}
            />
          ) : undefined}
        </View>
        <AppText>{props.value}</AppText>
      </CardContent>
    </Card>
  );
}
