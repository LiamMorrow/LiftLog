import { spacing, useAppTheme } from '@/hooks/useAppTheme';
import { useTranslate } from '@tolgee/react';
import { View } from 'react-native';
import { AppText } from '@/components/foundation/app-text';
import { NumberInput } from '@/components/foundation/editors/number-inputs';
import { useDerivedState } from '@/hooks/useDerivedState';

export function PowerEditor(props: {
  power: number | undefined;
  placeholder: number | undefined;
  onChange: (power: number | undefined) => void;
}) {
  const { t } = useTranslate();
  const { colors } = useAppTheme();
  const [text, setText] = useDerivedState(props.power, (power) => power?.toString() ?? '');

  const changeText = (next: string) => {
    setText(next);
    const trimmed = next.trim();
    if (trimmed === '') {
      props.onChange(undefined);
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isInteger(parsed) && parsed >= 0) {
      props.onChange(parsed);
    }
  };

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
      <NumberInput
        testID="power-input"
        size="large"
        autoFocus
        value={text}
        onChangeText={changeText}
        placeholder={props.placeholder?.toString()}
        keyboardType="number-pad"
        accessibilityLabel={t('exercise.power.label')}
        flex={1}
      />
      <AppText variant="titleLarge" style={{ color: colors.onSurfaceVariant }}>
        W
      </AppText>
    </View>
  );
}
