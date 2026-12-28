import { spacing, useAppTheme } from '@/hooks/useAppTheme';
import { createContext, type ReactNode, useContext } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

const CoveredMarginContext = createContext(0);

/** How much of the start of the page the rail covers. A panel with its own background has to start after that width. */
export function useMarginUnderRail() {
  return useContext(CoveredMarginContext);
}

/**
 * Puts a rail beside the pages. Material has no page margin beside a rail, which is why the rail covers the margin of
 * the pages. The rail has no background there, in order to show ripples and shadows that reach into the margin. The
 * provider keeps the pages from adding the side inset that the rail already clears.
 */
export function RailLayout({ rail, children }: { rail: ReactNode; children: ReactNode }) {
  const { colors } = useAppTheme();
  const coveredMargin = rail ? spacing.pageHorizontalMargin : 0;

  return (
    <View style={styles.row}>
      {rail ? (
        <View style={styles.rail}>
          <View style={[styles.railBackground, { end: coveredMargin, backgroundColor: colors.pageBackground }]} />
          {rail}
        </View>
      ) : undefined}
      <SafeAreaProvider style={{ marginStart: -coveredMargin }}>
        <CoveredMarginContext value={coveredMargin}>{children}</CoveredMarginContext>
      </SafeAreaProvider>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flex: 1,
    flexDirection: 'row',
  },
  rail: {
    flexDirection: 'row',
    zIndex: 1,
  },
  railBackground: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    start: 0,
  },
});
