import type { Meta, StoryObj } from '@storybook/react-native';
import CalendarMonthIcon from '@expo/material-symbols/calendar_month.xml';
import FitnessCenterIcon from '@expo/material-symbols/fitness_center.xml';
import ForumIcon from '@expo/material-symbols/forum.xml';
import { NavigationRail, type NavigationRailItem } from '@/components/foundation/navigation-rail';

const items: NavigationRailItem[] = [
  {
    key: 'workout',
    label: 'Workout',
    icon: { icon: FitnessCenterIcon, systemImage: 'dumbbell' },
    selectedIcon: { icon: FitnessCenterIcon, systemImage: 'dumbbell' },
    isSelected: true,
    onPress: () => {},
  },
  {
    key: 'feed',
    label: 'Feed',
    icon: { icon: ForumIcon, systemImage: 'bubble.left.and.bubble.right' },
    selectedIcon: { icon: ForumIcon, systemImage: 'bubble.left.and.bubble.right' },
    isSelected: false,
    badge: '3',
    onPress: () => {},
  },
  {
    key: 'history',
    label: 'History',
    icon: { icon: CalendarMonthIcon, systemImage: 'calendar' },
    selectedIcon: { icon: CalendarMonthIcon, systemImage: 'calendar' },
    isSelected: false,
    onPress: () => {},
  },
];

const meta = {
  title: 'Foundation/NavigationRail',
  component: NavigationRail,
  args: { items },
} satisfies Meta<typeof NavigationRail>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
