import type { Meta, StoryObj } from '@storybook/react-native';
import { ExpandChevron } from '@/components/foundation/expand-chevron';

const meta = {
  title: 'Foundation/ExpandChevron',
  component: ExpandChevron,
  args: { isExpanded: false },
} satisfies Meta<typeof ExpandChevron>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Collapsed: Story = {};

export const Expanded: Story = { args: { isExpanded: true } };
