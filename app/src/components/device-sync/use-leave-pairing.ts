import { useRouter } from 'expo-router';

/** Goes back, or to the device sync settings if a link opened the app and there is no page to go back to. */
export function useLeavePairing() {
  const { back, canGoBack, replace } = useRouter();
  return () => (canGoBack() ? back() : replace('/settings/device-sync', { withAnchor: true }));
}
