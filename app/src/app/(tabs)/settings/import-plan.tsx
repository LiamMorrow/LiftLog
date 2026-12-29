import { FormPage } from '@/components/layout/form-page';
import { PageActions } from '@/components/foundation/page-actions';
import AssignmentAddIcon from '@expo/material-symbols/assignment_add.xml';
import { AppText } from '@/components/foundation/app-text';
import SessionSummary from '@/components/session-summary/session-summary';
import SessionSummaryTitle from '@/components/session-summary/session-summary-title';
import { spacing } from '@/hooks/useAppTheme';
import { usePreferredWeightUnit } from '@/hooks/usePreferredWeightUnit';
import { Session } from '@liftlog/models/session-models';
import { useAppSelector } from '@/store';
import { clearPendingImport, savePlan, selectPendingImport } from '@/store/program';
import { uuid } from '@liftlog/models/utils/uuid';
import { useTranslate } from '@tolgee/react';
import { useRouter } from 'expo-router';
import { Fragment } from 'react';
import { View } from 'react-native';
import { useDispatch } from 'react-redux';
import { useOnDismiss } from '@/hooks/useOnDismiss';

export default function ImportPlan() {
  const pending = useAppSelector(selectPendingImport);
  const dispatch = useDispatch();
  const { t } = useTranslate();
  const { replace } = useRouter();
  const preferredWeightUnit = usePreferredWeightUnit();

  useOnDismiss(() => dispatch(clearPendingImport()));

  const save = () => {
    if (!pending) {
      return;
    }
    const programId = uuid();
    dispatch(savePlan({ programId, programBlueprint: pending }));
    replace(`/settings/program-list?focusprogramId=${programId}`);
  };

  return (
    <FormPage
      title={t('plan.import.title')}
      actions={
        pending ? (
          <PageActions
            primaryKind="commit"
            primary={{
              label: t('plan.import.save.button'),
              icon: AssignmentAddIcon,
              systemImage: 'plus',
              onPress: save,
            }}
          />
        ) : undefined
      }
    >
      {pending && (
        <View style={{ gap: spacing[2] }}>
          <AppText variant="headlineSmall">{pending.name}</AppText>
          {pending.sessions.map((session, i) => (
            <Fragment key={i}>
              <SessionSummaryTitle session={Session.getEmptySession(session, preferredWeightUnit)} />
              <SessionSummary session={Session.getEmptySession(session, preferredWeightUnit)} />
            </Fragment>
          ))}
        </View>
      )}
    </FormPage>
  );
}
