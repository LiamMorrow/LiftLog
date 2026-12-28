import { Platform, useWindowDimensions } from 'react-native';

const tabletWindowMinWidth = 700;
const tabletWindowMinHeight = 480;

/** Leaves room for a row of five sets beside the side pane of a workout. */
const twoPaneMinWidth = 760;

export function useIsLandscape() {
  const { width, height } = useWindowDimensions();
  return width > height;
}

/** Material shows a navigation bar in narrower windows, and a navigation rail from this width. */
const railWindowMinWidth = 600;

export const navigationRailWidth = 96;

export function useIsRailShown() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'android' && width >= railWindowMinWidth;
}

/** A phone in landscape. */
export function useIsShortWindow() {
  const { height } = useWindowDimensions();
  return height < tabletWindowMinHeight;
}

/** Measures the space beside the navigation rail. */
function useHasTabletPageWidth(minWidth: number) {
  const { width } = useWindowDimensions();
  const isShort = useIsShortWindow();
  const isRailShown = useIsRailShown();
  const pageWidth = isRailShown ? width - navigationRailWidth : width;
  return pageWidth >= minWidth && !isShort;
}

export function useIsTabletWindow() {
  return useHasTabletPageWidth(tabletWindowMinWidth);
}

export function useHasTwoPanes() {
  return useHasTabletPageWidth(twoPaneMinWidth);
}
