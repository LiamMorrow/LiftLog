import { spacing } from '@/hooks/useAppTheme';
import { useHeaderInset } from '@/hooks/useHeaderInset';
import { createContext, type ReactNode, useContext } from 'react';
import { View } from 'react-native';

const IsPinnedContext = createContext(false);

/** Whether a component sits at the top of a pane, where the component fills the width and nothing scrolls beneath it. */
export function useIsPinned() {
  return useContext(IsPinnedContext);
}

interface PinnedPaneProps {
  /** Stays at the top while the children scroll. */
  pinned: ReactNode;
  children: ReactNode;
}

/** A pane that keeps some content in view above children that scroll on their own. */
export function PinnedPane({ pinned, children }: PinnedPaneProps) {
  const headerInset = useHeaderInset();

  return (
    <View style={{ flex: 1, paddingTop: headerInset }}>
      <View style={{ paddingHorizontal: spacing.pageHorizontalMargin }}>
        <IsPinnedContext value={true}>{pinned}</IsPinnedContext>
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}
