import type { Meta, StoryObj } from '@storybook/react-native';
import { LinkChevron } from '@/components/foundation/link-chevron';

const meta = {
  title: 'Foundation/LinkChevron',
  component: LinkChevron,
} satisfies Meta<typeof LinkChevron>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
