import * as Device from 'expo-device';
import { Platform } from 'react-native';

/** iOS reports every device's name as "iPhone" or "iPad" */
export function getDefaultDeviceName(): string {
  const name = Platform.OS === 'ios' ? Device.modelName : (Device.deviceName ?? Device.modelName);
  return name ?? 'LiftLog';
}
