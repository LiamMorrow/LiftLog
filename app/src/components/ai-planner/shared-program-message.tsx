import { AppText } from '@/components/foundation/app-text';
import { spacing } from '@/hooks/useAppTheme';
import { Fragment } from 'react';
import { View } from 'react-native';
import SessionSummary from '@/components/session-summary/session-summary';
import SessionSummaryTitle from '@/components/session-summary/session-summary-title';
import { AiChatSharedProgramMessage } from '@liftlog/models/ai-models';
import { Session } from '@liftlog/models/session-models';
import { usePreferredWeightUnit } from '@/hooks/usePreferredWeightUnit';

export function SharedProgramMessage({ message, isUser }: { message: AiChatSharedProgramMessage; isUser: boolean }) {
  const preferredWeightUnit = usePreferredWeightUnit();
  const color = isUser ? 'onPrimary' : 'onSurface';
  return (
    <View style={{ gap: spacing[2] }}>
      <AppText variant="headlineSmall" color={color}>
        {message.programName}
      </AppText>
      {message.blueprint.sessions.map((s, i) => (
        <Fragment key={i}>
          <SessionSummaryTitle session={Session.getEmptySession(s, preferredWeightUnit)} color={color} />
          <SessionSummary session={Session.getEmptySession(s, preferredWeightUnit)} color={color} />
        </Fragment>
      ))}
    </View>
  );
}
