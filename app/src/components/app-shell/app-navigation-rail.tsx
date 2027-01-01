import { type AppTab } from '@/components/app-shell/use-app-tabs';
import { NavigationRail } from '@/components/foundation/navigation-rail';
import { useNavigation } from 'expo-router';
import { CommonActions, StackActions, useNavigationState } from 'expo-router/react-navigation';

export function AppNavigationRail({ tabs }: { tabs: AppTab[] }) {
  const navigation = useNavigation();
  const tabsState = useNavigationState((state) => state.routes.find((route) => route.name === '(tabs)')?.state);
  const selectedRoute = tabsState?.routes[tabsState.index ?? 0];
  const selectedTabName = selectedRoute?.name ?? tabs[0]?.name;

  const selectTab = (name: string) => {
    if (name !== selectedTabName) {
      navigation.dispatch({ ...CommonActions.navigate(name), target: tabsState?.key });
    } else if (selectedRoute?.state?.key) {
      navigation.dispatch({ ...StackActions.popToTop(), target: selectedRoute.state.key });
    }
  };

  return (
    <NavigationRail
      items={tabs
        .filter((tab) => !tab.isHidden)
        .map((tab) => ({
          key: tab.name,
          label: tab.label,
          ...tab.railIcons,
          badge: tab.badge,
          isSelected: tab.name === selectedTabName,
          onPress: () => selectTab(tab.name),
        }))}
    />
  );
}
