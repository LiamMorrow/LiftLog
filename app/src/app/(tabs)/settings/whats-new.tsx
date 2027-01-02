import { FormPage } from '@/components/layout/form-page';
import { Card, CardContent } from '@/components/foundation/card';
import { NativeButton } from '@/components/foundation/native-button';
import { iconSizes, spacing, useAppTheme } from '@/hooks/useAppTheme';
import { latestWhatsNewId, whatsNewEntries, WhatsNewEntry } from '@/models/whats-new';
import { useAppSelector } from '@/store';
import { selectHasUnseenWhatsNew, setLastSeenWhatsNewId } from '@/store/settings';
import { T, useTranslate } from '@tolgee/react';
import { Href, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { AppText } from '@/components/foundation/app-text';
import { NativeIcon } from '@/components/foundation/native-icon';
import { useDispatch } from 'react-redux';

export default function WhatsNew() {
  const { t } = useTranslate();
  const dispatch = useDispatch();
  const hasUnseen = useAppSelector(selectHasUnseenWhatsNew);

  useEffect(() => {
    if (hasUnseen) {
      dispatch(setLastSeenWhatsNewId(latestWhatsNewId));
    }
  }, [hasUnseen, dispatch]);

  const entries = [...whatsNewEntries].reverse();

  return (
    <FormPage title={t('whats_new.title')}>
      <View style={{ gap: spacing[2] }}>
        {entries.map((entry) => (
          <WhatsNewCard key={entry.id} entry={entry} />
        ))}
      </View>
    </FormPage>
  );
}

function WhatsNewCard({ entry }: { entry: WhatsNewEntry }) {
  const { colors } = useAppTheme();
  const { t } = useTranslate();
  const { push } = useRouter();
  const goToFeature = (route: Href) => push(route);

  return (
    <Card>
      <CardContent style={{ gap: spacing[2] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[3] }}>
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.secondaryContainer,
            }}
          >
            <NativeIcon
              icon={entry.icon}
              systemImage={entry.systemImage}
              size={iconSizes.large}
              color={colors.onSecondaryContainer}
            />
          </View>
          <AppText variant="titleMedium" style={{ flexShrink: 1 }}>
            <T keyName={entry.titleKey} />
          </AppText>
        </View>
        <AppText variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>
          <T keyName={entry.bodyKey} />
        </AppText>
        {entry.cta && (
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <NativeButton variant="text" label={t(entry.cta.labelKey)} onPress={() => goToFeature(entry.cta!.route)} />
          </View>
        )}
      </CardContent>
    </Card>
  );
}
