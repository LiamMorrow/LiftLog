import { SegmentedGroup } from '@/components/foundation/segmented-list';
import { SegmentedListTextInput } from '@/components/foundation/segmented-list-text-input';
import { useTranslate } from '@tolgee/react';

const MAX_DEVICE_NAME_LENGTH = 40;

export function DeviceNameInput(props: { value: string; onChangeText: (value: string) => void }) {
  const { t } = useTranslate();
  return (
    <SegmentedGroup>
      <SegmentedListTextInput
        label={t('device_sync.device_name.label')}
        supportingText={t('device_sync.device_name.explanation')}
        value={props.value}
        onChangeText={props.onChangeText}
        maxLength={MAX_DEVICE_NAME_LENGTH}
      />
    </SegmentedGroup>
  );
}
