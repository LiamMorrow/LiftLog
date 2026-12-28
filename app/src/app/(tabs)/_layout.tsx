import { AppNavigationRail } from '@/components/app-shell/app-navigation-rail';
import { useAppTabs } from '@/components/app-shell/use-app-tabs';
import { InsideTabs } from '@/components/layout/inside-tabs';
import { RailLayout } from '@/components/layout/rail-layout';
import { useAppTheme } from '@/hooks/useAppTheme';
import { useIsRailShown } from '@/hooks/useWindowLayout';
import { NativeTabs } from 'expo-router/native-tabs';
import { Platform } from 'react-native';

export default function TabsLayout() {
  const { colors } = useAppTheme();
  const tabs = useAppTabs();
  const isRailShown = useIsRailShown();

  const itemColors = Platform.select({
    ios: { iconColor: colors.onSurfaceVariant, tintColor: colors.primary },
    default: {
      iconColor: { default: colors.onSurfaceVariant, selected: colors.onSecondaryContainer },
      labelStyle: { default: { color: colors.onSurfaceVariant }, selected: { color: colors.secondary } },
    },
  });

  const nativeTabs = (
    <NativeTabs
      hidden={isRailShown}
      indicatorColor={colors.secondaryContainer}
      rippleColor={colors.onSecondaryContainer + '1A'}
      backgroundColor={isRailShown ? colors.surface : colors.surfaceContainer}
      labelVisibilityMode="labeled"
      {...itemColors}
    >
      {tabs.map((tab) => (
        <NativeTabs.Trigger key={tab.name} name={tab.name} hidden={tab.isHidden}>
          <NativeTabs.Trigger.Label>{tab.label}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon {...tab.tabBarIcon} />
          {tab.badge ? <NativeTabs.Trigger.Badge>{tab.badge}</NativeTabs.Trigger.Badge> : null}
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );

  return (
    <InsideTabs>
      {Platform.OS === 'android' ? (
        <RailLayout rail={isRailShown ? <AppNavigationRail tabs={tabs} /> : undefined}>{nativeTabs}</RailLayout>
      ) : (
        nativeTabs
      )}
    </InsideTabs>
  );
}
