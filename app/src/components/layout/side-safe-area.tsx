import { useAppTheme } from '@/hooks/useAppTheme';
import { createContext, type ReactNode, useContext } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const SidesAreClearContext = createContext(false);

/**
 * Keeps its children clear of the camera cutout at the sides of the window. SafeAreaView adds the insets of the whole
 * window wherever it sits, which is why a nested SideSafeArea adds no insets.
 */
export function SideSafeArea({ children }: { children: ReactNode }) {
  const { colors } = useAppTheme();
  const sidesAreClear = useContext(SidesAreClearContext);
  const content = <View style={{ flex: 1 }}>{children}</View>;

  if (sidesAreClear) {
    return content;
  }

  return (
    <SafeAreaView
      edges={{ left: 'additive', right: 'additive', top: 'off', bottom: 'off' }}
      style={{ flex: 1, backgroundColor: colors.pageBackground }}
    >
      <SidesAreClearContext value={true}>{content}</SidesAreClearContext>
    </SafeAreaView>
  );
}
