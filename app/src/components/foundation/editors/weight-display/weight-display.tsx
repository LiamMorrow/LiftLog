import { useTranslate } from '@tolgee/react';
import BigNumber from 'bignumber.js';
import { useState } from 'react';
import { View } from 'react-native';
import { Weight } from '@liftlog/models/weight';
import { rounding, spacing, useAppTheme } from '@/hooks/useAppTheme';
import TouchableRipple from '@/components/foundation/touchable-ripple';
import WeightFormat from '@/components/foundation/weight-format';
import { DockedEditor } from '@/components/foundation/edit-dock';
import { WeightEditor } from '@/components/foundation/editors/weight-editor';

type WeightDisplayProps = {
  increment: BigNumber;
  label?: string;
  isReadonly?: boolean;
  allowNegative?: boolean;
} & (
  | {
      allowNull: true;
      weight: Weight | undefined;
      updateWeight: (weight: Weight | undefined) => void;
    }
  | {
      allowNull?: false;
      weight: Weight;
      updateWeight: (weight: Weight) => void;
    }
);
export default function WeightDisplay(props: WeightDisplayProps) {
  const { t } = useTranslate();
  const { colors } = useAppTheme();
  const [editorOpen, setEditorOpen] = useState(false);

  if (props.isReadonly) {
    return <WeightFormat variant="bodyLarge" weight={props.weight} />;
  }

  return (
    <>
      <View
        style={{
          backgroundColor: colors.tileBackgroundHigh,
          borderRadius: rounding.roundedRectangleRadius,
          overflow: 'hidden',
        }}
      >
        <TouchableRipple
          testID="weight-display"
          accessibilityRole="button"
          onPress={() => setEditorOpen(true)}
          style={{ paddingHorizontal: spacing[4], paddingVertical: spacing[2] }}
        >
          <WeightFormat variant="bodyLarge" weight={props.weight} />
        </TouchableRipple>
      </View>
      <DockedEditor
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={props.label ?? t('weight.weight.label')}
      >
        {props.allowNull ? (
          <WeightEditor
            allowNull
            weight={props.weight}
            updateWeight={props.updateWeight}
            increment={props.increment}
            allowNegative={props.allowNegative}
          />
        ) : (
          <WeightEditor
            weight={props.weight}
            updateWeight={props.updateWeight}
            increment={props.increment}
            allowNegative={props.allowNegative}
          />
        )}
      </DockedEditor>
    </>
  );
}
