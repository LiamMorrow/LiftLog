import CalendarMonthFilledIcon from '@/components/app-shell/icons/calendar_month_fill.xml';
import ForumFilledIcon from '@/components/app-shell/icons/forum_fill.xml';
import SettingsFilledIcon from '@/components/app-shell/icons/settings_fill.xml';
import { type NavigationRailItem } from '@/components/foundation/navigation-rail';
import { useAppSelector } from '@/store';
import { selectIncomingFriendRequestCount } from '@/store/feed';
import BarChartIcon from '@expo/material-symbols/bar_chart.xml';
import CalendarMonthIcon from '@expo/material-symbols/calendar_month.xml';
import FitnessCenterIcon from '@expo/material-symbols/fitness_center.xml';
import ForumIcon from '@expo/material-symbols/forum.xml';
import SettingsIcon from '@expo/material-symbols/settings.xml';
import { useTranslate } from '@tolgee/react';
import { type NativeTabsTriggerIconProps } from 'expo-router/native-tabs';

export interface AppTab {
  name: string;
  label: string;
  tabBarIcon: NativeTabsTriggerIconProps;
  railIcons: Pick<NavigationRailItem, 'icon' | 'selectedIcon'>;
  isHidden?: boolean;
  badge?: string;
}

export function useAppTabs(): AppTab[] {
  const { t } = useTranslate();
  const friendRequestCount = useAppSelector(selectIncomingFriendRequestCount);
  const showFeed = useAppSelector((x) => x.settings.showFeed);

  return [
    {
      name: '(session)',
      label: t('workout.workout.label'),
      tabBarIcon: {
        sf: { default: 'dumbbell', selected: 'dumbbell.fill' },
        md: { default: 'fitness_center', selected: 'fitness_center' },
      },
      railIcons: {
        icon: { icon: FitnessCenterIcon, systemImage: 'dumbbell' },
        selectedIcon: { icon: FitnessCenterIcon, systemImage: 'dumbbell.fill' },
      },
    },
    {
      name: 'feed',
      label: t('feed.feed.title'),
      tabBarIcon: {
        sf: { default: 'bubble.left.and.bubble.right', selected: 'bubble.left.and.bubble.right.fill' },
        md: { default: 'forum', selected: 'forum' },
      },
      railIcons: {
        icon: { icon: ForumIcon, systemImage: 'bubble.left.and.bubble.right' },
        selectedIcon: { icon: ForumFilledIcon, systemImage: 'bubble.left.and.bubble.right.fill' },
      },
      isHidden: !showFeed,
      badge: friendRequestCount ? friendRequestCount.toString() : undefined,
    },
    {
      name: 'stats',
      label: t('stats.stats.title'),
      tabBarIcon: {
        sf: { default: 'chart.bar', selected: 'chart.bar.fill' },
        md: { default: 'bar_chart', selected: 'bar_chart' },
      },
      railIcons: {
        icon: { icon: BarChartIcon, systemImage: 'chart.bar' },
        selectedIcon: { icon: BarChartIcon, systemImage: 'chart.bar.fill' },
      },
    },
    {
      name: 'history',
      label: t('generic.history.title'),
      tabBarIcon: { sf: 'calendar', md: { default: 'calendar_month', selected: 'calendar_month' } },
      railIcons: {
        icon: { icon: CalendarMonthIcon, systemImage: 'calendar' },
        selectedIcon: { icon: CalendarMonthFilledIcon, systemImage: 'calendar' },
      },
    },
    {
      name: 'settings',
      label: t('settings.settings.title'),
      tabBarIcon: { sf: 'gear', md: { default: 'settings', selected: 'settings' } },
      railIcons: {
        icon: { icon: SettingsIcon, systemImage: 'gear' },
        selectedIcon: { icon: SettingsFilledIcon, systemImage: 'gear' },
      },
    },
  ];
}
