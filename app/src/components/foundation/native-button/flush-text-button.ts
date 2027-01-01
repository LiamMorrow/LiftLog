import { spacing } from '@/hooks/useAppTheme';
import { Platform } from 'react-native';

/** A Material text button insets its label, so it needs pulling out for the label to end on the page margin. */
export function flushTextButton({ compact = false } = {}) {
  return Platform.select({ android: { marginEnd: -(compact ? spacing[2] : spacing[3]) } });
}
