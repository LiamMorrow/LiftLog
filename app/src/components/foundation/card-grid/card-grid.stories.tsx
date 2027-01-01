import type { Meta, StoryObj } from '@storybook/react-native';
import { fn } from 'storybook/test';
import { AppText } from '@/components/foundation/app-text';
import { CardGrid } from '@/components/foundation/card-grid';
import EmptyInfo from '@/components/foundation/empty-info';
import { NativeButton } from '@/components/foundation/native-button';

const workouts = ['Push', 'Pull', 'Legs'];

const meta = {
  title: 'Foundation/CardGrid',
  component: CardGrid<string>,
  args: {
    items: workouts,
    keySelector: (item: string) => item,
    renderItemContent: (item: string) => <AppText variant="titleMedium">{item}</AppText>,
    emptyTemplate: <EmptyInfo>No workouts yet</EmptyInfo>,
  },
} satisfies Meta<typeof CardGrid<string>>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithActions: Story = {
  args: {
    renderItemActions: () => <NativeButton variant="text" label="Start" onPress={fn()} />,
  },
};

export const Empty: Story = { args: { items: [] } };
