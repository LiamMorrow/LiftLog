import { ProgressBarProps } from '@/components/foundation/progress-bar/progress-bar-props';
import { useAppTheme } from '@/hooks/useAppTheme';
import { Host, LinearWavyProgressIndicator } from '@expo/ui/jetpack-compose';
import { fillMaxWidth } from '@expo/ui/jetpack-compose/modifiers';

export function ProgressBar({ progress }: ProgressBarProps) {
  const { colors } = useAppTheme();
  return (
    <Host
      matchContents={{ vertical: true }}
      style={{ width: '100%' }}
      seedColor={colors.seedColor}
      colorScheme={colors.scheme}
    >
      <LinearWavyProgressIndicator progress={progress} modifiers={[fillMaxWidth()]} />
    </Host>
  );
}
