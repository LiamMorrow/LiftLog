import { InlineHost } from '@/components/foundation/inline-host';
import { ProgressBarProps } from '@/components/foundation/progress-bar/progress-bar-props';
import { ProgressView } from '@expo/ui/swift-ui';
import { progressViewStyle } from '@expo/ui/swift-ui/modifiers';

export function ProgressBar({ progress }: ProgressBarProps) {
  return (
    <InlineHost matchContents={{ vertical: true }} style={{ width: '100%' }}>
      <ProgressView value={progress} modifiers={[progressViewStyle('linear')]} />
    </InlineHost>
  );
}
