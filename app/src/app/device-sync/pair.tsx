import { OriginalDevicePairing } from '@/components/device-sync/original-device-pairing';
import { fromPairingUrlFragment } from '@liftlog/sync/pairing-link';
import { useLocalSearchParams } from 'expo-router';

export default function DeviceSyncPairPage() {
  const { '#': fragment } = useLocalSearchParams<{ '#'?: string }>();
  return <OriginalDevicePairing link={fromPairingUrlFragment(fragment)} />;
}
