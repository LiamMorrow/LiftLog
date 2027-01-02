import type { Meta, StoryObj } from '@storybook/react-native';
import BigNumber from 'bignumber.js';
import { useState } from 'react';
import { View } from 'react-native';
import { EditDockHost, EditDockProvider } from '@/components/foundation/edit-dock';
import { SegmentedGroup } from '@/components/foundation/segmented-list';
import { SegmentedListWeight } from '@/components/foundation/segmented-list-weight';
import { Weight } from '@liftlog/models/weight';

function DockedWeightRow({ isReadonly }: { isReadonly: boolean }) {
  const [weight, setWeight] = useState<Weight | undefined>(new Weight(82.5, 'kilograms'));
  return (
    <EditDockProvider>
      <View style={{ flex: 1, justifyContent: 'space-between' }}>
        <SegmentedGroup>
          <SegmentedListWeight
            label="Body weight"
            weight={weight}
            updateWeight={setWeight}
            increment={new BigNumber('0.1')}
            isReadonly={isReadonly}
          />
        </SegmentedGroup>
        <EditDockHost>
          <View style={{ height: 1 }} />
        </EditDockHost>
      </View>
    </EditDockProvider>
  );
}

const meta = {
  title: 'Foundation/SegmentedListWeight',
  component: DockedWeightRow,
  args: { isReadonly: false },
} satisfies Meta<typeof DockedWeightRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Editable: Story = {};

export const ReadOnly: Story = { args: { isReadonly: true } };
