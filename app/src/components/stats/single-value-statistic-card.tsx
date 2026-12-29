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
}) {
  const { colors } = useAppTheme();
  return (
    <Card style={{ flex: 1 }} onPress={props.onPress}>
      <CardContent style={{ flexGrow: 1, justifyContent: 'space-between', gap: spacing[1], padding: spacing[3] }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: spacing[2],
          }}
        >
          <View style={{ paddingTop: spacing[0.5] }}>
            <NativeIcon icon={props.icon} systemImage={props.systemImage} size={16} color={colors.primary} />
          </View>
          <AppText variant="labelLarge" numberOfLines={3} style={{ flex: 1 }}>
            {props.title}
          </AppText>
        </View>
        <AppText>{props.value}</AppText>
      </CardContent>
    </Card>
  );
}
