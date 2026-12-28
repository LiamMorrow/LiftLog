import { useAppTheme } from '@/hooks/useAppTheme';
import { useAppSelector } from '@/store';
import { selectIncomingFriendRequestCount } from '@/store/feed';
import { useTranslate } from '@tolgee/react';
import { NativeTabs } from 'expo-router/native-tabs';
import { Platform } from 'react-native';

export default function TabsLayout() {
  const { t } = useTranslate();
  const { colors } = useAppTheme();
  const friendRequestCount = useAppSelector(selectIncomingFriendRequestCount);
  const showFeed = useAppSelector((x) => x.settings.showFeed);

  const itemColors = Platform.select({
    ios: { iconColor: colors.onSurfaceVariant, tintColor: colors.primary },
    default: {
      iconColor: { default: colors.onSurfaceVariant, selected: colors.onSecondaryContainer },
      labelStyle: { default: { color: colors.onSurfaceVariant }, selected: { color: colors.secondary } },
    },
  });

  return (
    <NativeTabs
      indicatorColor={colors.secondaryContainer}
      rippleColor={colors.onSecondaryContainer + '1A'}
      backgroundColor={colors.surfaceContainer}
      labelVisibilityMode="labeled"
      {...itemColors}
    >
      <NativeTabs.Trigger name="(session)">
        <NativeTabs.Trigger.Label>{t('workout.workout.label')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'dumbbell', selected: 'dumbbell.fill' }}
          md={{ default: 'fitness_center', selected: 'fitness_center' }}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="feed" hidden={!showFeed}>
        <NativeTabs.Trigger.Icon
          sf={{
            default: 'bubble.left.and.bubble.right',
            selected: 'bubble.left.and.bubble.right.fill',
          }}
          md={{ default: 'forum', selected: 'forum' }}
        />
        <NativeTabs.Trigger.Label>{t('feed.feed.title')}</NativeTabs.Trigger.Label>
        {friendRequestCount ? (
          <NativeTabs.Trigger.Badge>{friendRequestCount.toString()}</NativeTabs.Trigger.Badge>
        ) : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="stats">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'chart.bar', selected: 'chart.bar.fill' }}
          md={{ default: 'bar_chart', selected: 'bar_chart' }}
        />
        <NativeTabs.Trigger.Label>{t('stats.stats.title')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="history">
        <NativeTabs.Trigger.Icon sf="calendar" md={{ default: 'calendar_month', selected: 'calendar_month' }} />
        <NativeTabs.Trigger.Label>{t('generic.history.title')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Icon sf="gear" md={{ default: 'settings', selected: 'settings' }} />
        <NativeTabs.Trigger.Label>{t('settings.settings.title')}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
