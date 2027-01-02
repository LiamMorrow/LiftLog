import { IntegerInput } from '@/components/foundation/editors/number-inputs';
import { NativeIcon } from '@/components/foundation/native-icon';
import AddIcon from '@expo/material-symbols/add.xml';
import RemoveIcon from '@expo/material-symbols/remove.xml';
import TouchableRipple from '@/components/foundation/touchable-ripple';
import { iconSizes, useAppTheme, spacing, rounding } from '@/hooks/useAppTheme';
import { ImageSourcePropType, View } from 'react-native';
import { SFSymbol } from 'sf-symbols-typescript';
import { AppText } from '@/components/foundation/app-text';
import { match } from 'ts-pattern';

interface FixedIncrementerProps {
  value: number;
  label: string;
  onValueChange: (value: number) => void;
  testID?: string;
}

export default function FixedIncrementer(props: FixedIncrementerProps) {
  const { colors } = useAppTheme();
  const betweenRadius = rounding.segmentedBetweenRadius;
  const capRadius = 10;

  return (
    <View
      testID={props.testID}
      style={{
        gap: spacing[0.5],
        justifyContent: 'center',
      }}
    >
      <AppText
        variant="labelLarge"
        style={{
          textAlign: 'center',
        }}
      >
        {props.label}
      </AppText>

      <View
        style={{
          borderTopStartRadius: capRadius,
          borderTopEndRadius: capRadius,
          borderBottomStartRadius: betweenRadius,
          borderBottomEndRadius: betweenRadius,
          backgroundColor: colors.tileBackground,
          overflow: 'hidden',
        }}
      >
        <IntegerInput
          onChange={props.onValueChange}
          value={props.value}
          accessibilityLabel={props.label}
          testID="fixed-value-input"
        />
      </View>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: spacing[0.5],
        }}
      >
        <ContainedSegmentIconButton
          icon={RemoveIcon}
          systemImage="minus"
          onPress={() => props.onValueChange(props.value - 1)}
          position="start"
          testID="fixed-decrement"
        />
        <ContainedSegmentIconButton
          icon={AddIcon}
          systemImage="plus"
          onPress={() => props.onValueChange(props.value + 1)}
          position="end"
          testID="fixed-increment"
        />
      </View>
    </View>
  );
}

interface ContainedSegmentIconButtonProps {
  position: 'start' | 'end' | 'middle';
  icon: ImageSourcePropType;
  systemImage: SFSymbol;
  onPress: () => void;
  testID?: string;
}
function ContainedSegmentIconButton(props: ContainedSegmentIconButtonProps) {
  const { colors } = useAppTheme();
  const betweenRadius = rounding.segmentedBetweenRadius;
  const capRadius = 10;
  const radius = match(props.position)
    .with('start', () => ({
      borderTopStartRadius: betweenRadius,
      borderTopEndRadius: betweenRadius,
      borderBottomStartRadius: capRadius,
      borderBottomEndRadius: betweenRadius,
    }))
    .with('middle', () => ({
      borderTopStartRadius: betweenRadius,
      borderTopEndRadius: betweenRadius,
      borderBottomStartRadius: betweenRadius,
      borderBottomEndRadius: betweenRadius,
    }))
    .with('end', () => ({
      borderTopStartRadius: betweenRadius,
      borderTopEndRadius: betweenRadius,
      borderBottomStartRadius: betweenRadius,
      borderBottomEndRadius: capRadius,
    }))
    .exhaustive();
  return (
    <TouchableRipple
      testID={props.testID}
      accessibilityRole="button"
      onPress={props.onPress}
      style={[
        radius,
        {
          flex: 1,
          height: 40,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.tileBackgroundHigh,
        },
      ]}
    >
      <NativeIcon
        icon={props.icon}
        systemImage={props.systemImage}
        size={iconSizes.large}
        color={colors.onSurfaceVariant}
      />
    </TouchableRipple>
  );
}
