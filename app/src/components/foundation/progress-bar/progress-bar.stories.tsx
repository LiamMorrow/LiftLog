import type { Meta, StoryObj } from '@storybook/react-native';
import { ProgressBar } from '@/components/foundation/progress-bar';

const meta = {
  title: 'Foundation/ProgressBar',
  component: ProgressBar,
  args: { progress: 0.4 },
} satisfies Meta<typeof ProgressBar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Empty: Story = { args: { progress: 0 } };
export const Full: Story = { args: { progress: 1 } };
