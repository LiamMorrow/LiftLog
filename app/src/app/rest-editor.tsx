import { FormPage } from '@/components/layout/form-page';
import { RestEditor } from '@/components/exercise-editor/rest-editor';
import { useRouteEditorSession } from '@/hooks/useRouteEditor';
import { Rest } from '@liftlog/models/blueprint-models';
import { useTranslate } from '@tolgee/react';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

export default function RestEditorPage() {
  const { requestId } = useLocalSearchParams<{ requestId: string }>();
  const { t } = useTranslate();
  const { input, send } = useRouteEditorSession<Rest>(requestId);
  const [rest, setRest] = useState(input);

  if (!rest) {
    return null;
  }

  const updateRest = (next: Rest) => {
    setRest(next);
    send(next);
  };

  return (
    <FormPage title={t('rest.rest.label')} avoidKeyboard>
      <RestEditor rest={rest} onRestUpdated={updateRest} />
    </FormPage>
  );
}
