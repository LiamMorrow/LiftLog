import { useAppTheme } from '@/hooks/useAppTheme';
import { headerOverlapsContent } from '@/hooks/useHeaderInset';
import { Stack } from 'expo-router';
import { ReactNode } from 'react';

export default function StackWithHeader({ children }: { children?: ReactNode }) {
  const { colors } = useAppTheme();

  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerBackButtonDisplayMode: 'minimal',
        headerTitleAlign: 'center',
        headerStyle: headerOverlapsContent ? undefined : { backgroundColor: colors.pageBackground },
        gestureEnabled: true,
        headerTransparent: headerOverlapsContent,
      }}
    >
      {children}
    </Stack>
  );
}
