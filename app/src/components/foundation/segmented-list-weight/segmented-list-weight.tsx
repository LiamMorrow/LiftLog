import { AppText } from '@/components/foundation/app-text';
import { DockedEditor } from '@/components/foundation/edit-dock';
import { WeightEditor } from '@/components/foundation/editors/weight-editor';
import { SegmentListFormElement } from '@/components/foundation/segmented-list';
import { formatWeight } from '@/utils/format-weight';
import { Weight } from '@liftlog/models/weight';
import BigNumber from 'bignumber.js';
import { useState } from 'react';

export function SegmentedListWeight(props: {
  label: string;
  weight: Weight | undefined;
  updateWeight: (weight: Weight | undefined) => void;
  increment: BigNumber;
  isReadonly?: boolean;
  testID?: string;
}) {
  const [editorOpen, setEditorOpen] = useState(false);

  return (
    <>
      <SegmentListFormElement
        testID={props.testID}
        label={props.label}
        onPress={props.isReadonly ? undefined : () => setEditorOpen(true)}
        right={
          <AppText variant="labelLarge" color={props.isReadonly ? 'onSurfaceVariant' : 'primary'}>
            {props.weight ? formatWeight(props.weight) : '-'}
          </AppText>
        }
      />
      <DockedEditor open={editorOpen} onClose={() => setEditorOpen(false)} title={props.label}>
        <WeightEditor allowNull weight={props.weight} updateWeight={props.updateWeight} increment={props.increment} />
      </DockedEditor>
    </>
  );
}
