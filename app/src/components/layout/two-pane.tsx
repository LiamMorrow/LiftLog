import { SideSafeArea } from '@/components/layout/side-safe-area';
import { useHasTwoPanes } from '@/hooks/useWindowLayout';
import { type ReactNode } from 'react';
import { View } from 'react-native';

interface TwoPaneProps {
  /** Shown beside the main pane when both fit, and not shown at all otherwise. Scrolls on its own. */
  side: ReactNode;
  /** Receives whether `side` is showing, and has to include the content of `side` itself when it isn't. */
  main: (isSplit: boolean) => ReactNode;
  /** Which edge of the window `side` sits against. */
  sidePosition?: 'start' | 'end';
}

export function TwoPane({ side, main, sidePosition = 'start' }: TwoPaneProps) {
  const isSplit = useHasTwoPanes();
  const sidePane = <View style={{ width: '42%', minWidth: 360, maxWidth: 440 }}>{side}</View>;

  return (
    <SideSafeArea>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        {isSplit && sidePosition === 'start' ? sidePane : undefined}
        <View style={{ flex: 1 }}>{main(isSplit)}</View>
        {isSplit && sidePosition === 'end' ? sidePane : undefined}
      </View>
    </SideSafeArea>
  );
}
