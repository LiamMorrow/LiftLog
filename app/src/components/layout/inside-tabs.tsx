import { createContext, type ReactNode, useContext } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const IsInsideTabsContext = createContext(false);

/** Marks the pages of the tabs. On Android the tabs already clear the bottom of the window for those pages. */
export function InsideTabs({ children }: { children: ReactNode }) {
  return <IsInsideTabsContext value={true}>{children}</IsInsideTabsContext>;
}

/** The part of the bottom of the window that a page has to clear itself. */
export function usePageBottomInset() {
  const { bottom } = useSafeAreaInsets();
  const isInsideTabs = useContext(IsInsideTabsContext);
  return Platform.OS === 'android' && isInsideTabs ? 0 : bottom;
}
