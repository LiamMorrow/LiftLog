import { AppThemeProvider, useAppTheme } from '@/hooks/useAppTheme';
import { I18nManager, LogBox, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppStateProvider } from '@/components/app-shell/app-state-provider';
import { PlanImportGate } from '@/components/app-shell/plan-import-gate';
import { SnackbarProvider } from '@/components/app-shell/snackbar-provider';
import { ConfirmProvider } from '@/components/foundation/confirm';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import ServicesProvider from '@/components/app-shell/services-provider';
import { install } from 'react-native-quick-crypto';
import StackWithHeader from '@/components/layout/stack-with-header';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { requireOptionalNativeModule } from 'expo';
import { useEffect } from 'react';
import { useDeviceSyncInbox } from '@/hooks/useDeviceSyncInbox';
import { useDeviceSyncUpdatePrompt } from '@/hooks/useDeviceSyncUpdatePrompt';
import { useSystemLanguageSync } from '@/hooks/useSystemLanguageSync';
import { useIsRailShown } from '@/hooks/useWindowLayout';
import { featureFlags } from 'react-native-screens';
import * as SplashScreen from 'expo-splash-screen';

void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: true });

install();
// Workaround for a react-native-screens bug, see docs/TechDebt.md.
featureFlags.experiment.androidResetScreenShadowStateOnOrientationChangeEnabled = false;

if (__DEV__) {
  // oxlint-disable-next-line typescript/no-unsafe-assignment
  const DevMenuPreferences = requireOptionalNativeModule('DevMenuPreferences');
  // oxlint-disable-next-line typescript/no-unsafe-call typescript/no-unsafe-member-access
  DevMenuPreferences?.setPreferencesAsync({ showFloatingActionButton: false, showsAtLaunch: false });
}

LogBox.ignoreAllLogs();

I18nManager.swapLeftAndRightInRTL?.(true);

export default function RootLayout() {
  return (
    <GestureHandlerRootView>
      <KeyboardProvider>
        <SafeAreaProvider>
          <ServicesProvider>
            <AppThemeProvider>
              <AppStateProvider>
                <SnackbarProvider>
                  <ConfirmProvider>
                    {Platform.OS === 'android' && <StatusBar style="auto" />}
                    <PlanImportGate />
                    <Layout />
                  </ConfirmProvider>
                </SnackbarProvider>
              </AppStateProvider>
            </AppThemeProvider>
          </ServicesProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

// The navigation rail clears the side inset, and the title bars beside the rail would add the same inset again.
const railSideInsetProps = {
  headerConfig: I18nManager.isRTL ? { disableRightInsetApplication: true } : { disableLeftInsetApplication: true },
};

function Layout() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const isRailShown = useIsRailShown();
  useSystemLanguageSync();
  useDeviceSyncInbox();
  useDeviceSyncUpdatePrompt();
  useEffect(() => {
    if (process.env.EXPO_PUBLIC_STORYBOOK_ENABLED === 'true') {
      router.push('/storybook');
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <StackWithHeader>
      <Stack.Screen
        name="(tabs)"
        options={{ headerShown: false, unstable_nativeProps: isRailShown ? railSideInsetProps : undefined }}
      />
      <Stack.Screen name="exercise-search" options={{ presentation: 'modal' }} />
      <Stack.Screen name="cardio-set-editor" options={{ presentation: 'modal' }} />
      <Stack.Screen name="copy-exercise" options={{ presentation: 'modal' }} />
      <Stack.Screen name="copy-workout" options={{ presentation: 'modal' }} />
      <Stack.Screen name="rest-editor" options={{ presentation: 'modal' }} />
      <Stack.Screen name="deload-options" options={{ presentation: 'modal' }} />
      <Stack.Screen name="progression-rule" options={{ presentation: 'modal' }} />
      <Stack.Screen name="progression-example" options={{ presentation: 'modal' }} />
      <Stack.Screen name="color-picker" options={{ presentation: 'modal' }} />
      <Stack.Screen name="language" options={{ presentation: 'modal' }} />
      <Stack.Screen
        name="welcome"
        options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }}
      />
      <Stack.Screen name="exercise-editor" options={{}} />
      <Stack.Screen name="exercise-descriptor-editor" />
      <Stack.Screen name="backend-header" />
      <Stack.Screen name="device-sync/pair" />
      <Stack.Screen
        name="exercise-history"
        options={{
          presentation: 'formSheet',
          sheetAllowedDetents: [0.6, 0.95],
          sheetGrabberVisible: true,
          sheetCornerRadius: 28,
          contentStyle: { backgroundColor: colors.pageBackground },
          headerShown: false,
        }}
      />
      <Stack.Screen name="workout-editor" />
      <Stack.Screen name="post-workout" />
      <Stack.Screen name="diff-save" />
      <Stack.Screen name="muscle-analysis" />
      <Stack.Screen name="storybook" options={{ headerShown: false }} />
    </StackWithHeader>
  );
}
