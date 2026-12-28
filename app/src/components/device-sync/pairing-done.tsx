import { PairingStatus } from '@/components/device-sync/pairing-status';
import { useLeavePairing } from '@/components/device-sync/use-leave-pairing';
import { PageActions } from '@/components/foundation/page-actions';
import CheckIcon from '@expo/material-symbols/check.xml';
import CheckCircleIcon from '@expo/material-symbols/check_circle.xml';
import { useTranslate } from '@tolgee/react';

export function PairingDone(props: { title: string; body: string }) {
  return <PairingStatus icon={CheckCircleIcon} systemImage="checkmark.circle" title={props.title} body={props.body} />;
}

export function PairingDoneActions() {
  const { t } = useTranslate();
  const leavePairing = useLeavePairing();
  return (
    <PageActions
      primaryKind="commit"
      primary={{
        label: t('generic.done.button'),
        icon: CheckIcon,
        systemImage: 'checkmark',
        onPress: leavePairing,
      }}
    />
  );
}
