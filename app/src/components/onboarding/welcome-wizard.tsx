import CalendarMonthIcon from '@expo/material-symbols/calendar_month.xml';
import DescriptionIcon from '@expo/material-symbols/description.xml';
import DevicesIcon from '@expo/material-symbols/devices.xml';
import ForumIcon from '@expo/material-symbols/forum.xml';
import LinkIcon from '@expo/material-symbols/link.xml';
import OpenInBrowserIcon from '@expo/material-symbols/open_in_browser.xml';
import NotificationsIcon from '@expo/material-symbols/notifications.xml';
import WeightIcon from '@expo/material-symbols/weight.xml';
import { NativeButton } from '@/components/foundation/native-button';
import { Pager } from '@/components/foundation/pager';
import { SelectPickerOption } from '@/components/foundation/select-picker';
import { SegmentedGroup, SegmentListFormElement } from '@/components/foundation/segmented-list';
import { SegmentedListLink } from '@/components/foundation/segmented-list-link';
import { SegmentedListSwitch } from '@/components/foundation/segmented-list-switch';
import { SegmentedListSelect } from '@/components/foundation/segmented-list-select';
import { NativeIcon } from '@/components/foundation/native-icon';
import ThemeChooser from '@/components/settings/theme-chooser';
import { spacing, useAppTheme } from '@/hooks/useAppTheme';
import { useNotificationsSettingText } from '@/hooks/useNotificationsSettingText';
import { LanguageLink } from '@/components/settings/language-link';
import { useAppSelector } from '@/store';
import {
  setColorSchemeSeed,
  setFirstDayOfWeek,
  setLastSeenWhatsNewId,
  setRestNotifications,
  setShowFeed,
  setThemeMode,
  setTrueBlackDarkTheme,
  setUseImperialUnits,
  setWelcomeWizardCompleted,
} from '@/store/settings';
import { latestWhatsNewId } from '@/models/whats-new';
import { getDateOnDay } from '@/utils/format-date';
import { DayOfWeek } from '@js-joda/core';
import { useTranslate } from '@tolgee/react';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/foundation/app-text';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch } from 'react-redux';
import { openUrl } from '@/utils/open-url';
import { useFormatDate } from '@/hooks/useFormatDate';
import { useServices } from '@/components/app-shell/services-provider';
import { useRouter } from 'expo-router';
import { HealthExportSwitch, useCanExportHealth } from '@/components/settings/health-export-switch';

export function WelcomeWizard() {
  const notificationsText = useNotificationsSettingText();
  const notificationsEnabled = useAppSelector((x) => x.settings.restNotifications);
  const formatDate = useFormatDate();
  const daysOfWeekOptions: SelectPickerOption<DayOfWeek>[] = [
    {
      value: DayOfWeek.SUNDAY,
      label: formatDate(getDateOnDay(DayOfWeek.SUNDAY), { weekday: 'long' }),
    },
    {
      value: DayOfWeek.MONDAY,
      label: formatDate(getDateOnDay(DayOfWeek.MONDAY), { weekday: 'long' }),
    },
    {
      value: DayOfWeek.TUESDAY,
      label: formatDate(getDateOnDay(DayOfWeek.TUESDAY), { weekday: 'long' }),
    },
    {
      value: DayOfWeek.WEDNESDAY,
      label: formatDate(getDateOnDay(DayOfWeek.WEDNESDAY), { weekday: 'long' }),
    },
    {
      value: DayOfWeek.THURSDAY,
      label: formatDate(getDateOnDay(DayOfWeek.THURSDAY), { weekday: 'long' }),
    },
    {
      value: DayOfWeek.FRIDAY,
      label: formatDate(getDateOnDay(DayOfWeek.FRIDAY), { weekday: 'long' }),
    },
    {
      value: DayOfWeek.SATURDAY,
      label: formatDate(getDateOnDay(DayOfWeek.SATURDAY), { weekday: 'long' }),
    },
  ];

  const { t } = useTranslate();
  const dispatch = useDispatch();
  const settings = useAppSelector((state) => state.settings);
  const hasSetUpDeviceSync = useAppSelector((x) => !!x.deviceSync.identity);
  const { dismiss, push } = useRouter();
  const { colors } = useAppTheme();
  const [currentPage, setCurrentPage] = useState(0);
  const canExportHealth = useCanExportHealth();
  const { notificationService } = useServices();

  const totalPages = 3;

  const closeWizard = () => {
    dispatch(setWelcomeWizardCompleted(true));
    dispatch(setLastSeenWhatsNewId(latestWhatsNewId));
    dismiss();
  };

  const requestNotificationPermission = async () => {
    if (notificationsEnabled) {
      await notificationService.requestPermission();
    }
  };

  const handleNext = async () => {
    if (currentPage < totalPages - 1) {
      setCurrentPage(currentPage + 1);
    } else {
      closeWizard();
      await requestNotificationPermission();
    }
  };

  const setUpDeviceSync = async () => {
    closeWizard();
    push('/settings/device-sync/new-device', { withAnchor: true });
    await requestNotificationPermission();
  };

  const handlePrevious = () => {
    if (currentPage > 0) {
      setCurrentPage(currentPage - 1);
    }
  };

  const renderCrashReportsPage = () => (
    <View style={styles.pageContent}>
      <View style={styles.headerSection}>
        <AppText variant="headlineMedium" style={styles.pageTitle}>
          {t('onboarding.welcome.title')}
        </AppText>
        <AppText variant="bodyLarge" style={styles.pageSubtitle}>
          {t('onboarding.welcome.subtitle')}
        </AppText>
      </View>

      <View style={styles.settingsSection}>
        <AppText variant="titleMedium">{t('onboarding.open_source.title')}</AppText>
        <AppText variant="bodyMedium" style={styles.sectionDescription}>
          {t('onboarding.open_source.body')}
        </AppText>
        <SegmentedGroup>
          <SegmentListFormElement
            label={t('onboarding.open_source.button')}
            icon={LinkIcon}
            systemImage="link"
            onPress={() => openUrl('https://github.com/LiamMorrow/LiftLog')}
            right={<NativeIcon icon={OpenInBrowserIcon} systemImage="arrow.up.right.square" size={20} />}
          />
          <SegmentListFormElement
            label={t('onboarding.privacy_policy.button')}
            icon={DescriptionIcon}
            systemImage="doc.text"
            onPress={() => openUrl('https://liftlog.online/privacy.html')}
            right={<NativeIcon icon={OpenInBrowserIcon} systemImage="arrow.up.right.square" size={20} />}
          />
        </SegmentedGroup>
      </View>
    </View>
  );

  const renderLocalizationPage = () => (
    <View style={styles.pageContent}>
      <View style={styles.headerSection}>
        <AppText variant="headlineMedium" style={styles.pageTitle}>
          {t('settings.localisation.title')}
        </AppText>
        <AppText variant="bodyLarge" style={styles.pageSubtitle}>
          {t('settings.localisation.subtitle')}
        </AppText>
      </View>

      <View style={styles.settingsSection}>
        <SegmentedGroup>
          <SegmentedListSwitch
            label={t('settings.use_imperial_units.label')}
            icon={WeightIcon}
            systemImage="scalemass"
            supportingText={t('settings.use_imperial_units.subtitle')}
            value={settings.useImperialUnits}
            onValueChange={(value) => dispatch(setUseImperialUnits(value))}
          />
          <SegmentedListSelect
            label={t('settings.first_day_of_week.label')}
            icon={CalendarMonthIcon}
            systemImage="calendar"
            supportingText={t('settings.first_day_of_week.subtitle')}
            value={settings.firstDayOfWeek}
            options={daysOfWeekOptions}
            onChange={(value) => dispatch(setFirstDayOfWeek(value))}
          />
          <LanguageLink />
        </SegmentedGroup>
        <ThemeChooser
          seed={settings.colorSchemeSeed}
          onUpdateTheme={(x) => dispatch(setColorSchemeSeed(x))}
          setTrueBlack={(b) => dispatch(setTrueBlackDarkTheme(b))}
          trueBlack={settings.trueBlackDarkTheme}
          themeMode={settings.themeMode}
          setThemeMode={(m) => dispatch(setThemeMode(m))}
        />
      </View>
    </View>
  );

  const renderNotificationsAndFeedPage = () => (
    <View style={styles.pageContent}>
      <View style={styles.headerSection}>
        <AppText variant="headlineMedium" style={styles.pageTitle}>
          {t('onboarding.notifications_and_feed.title')}
        </AppText>
        <AppText variant="bodyLarge" style={styles.pageSubtitle}>
          {t('onboarding.notifications_and_feed.subtitle')}
        </AppText>
      </View>

      <View style={styles.settingsSection}>
        <AppText variant="titleMedium">{t('settings.notifications.title')}</AppText>
        <SegmentedGroup>
          <SegmentedListSwitch
            {...notificationsText}
            icon={NotificationsIcon}
            systemImage="bell"
            value={settings.restNotifications}
            onValueChange={(value) => dispatch(setRestNotifications(value))}
          />
        </SegmentedGroup>

        <AppText variant="titleMedium" style={styles.topSpacing}>
          {t('feed.feed.title')}
        </AppText>
        <SegmentedGroup>
          <SegmentedListSwitch
            label={t('feed.show_feed.label')}
            icon={ForumIcon}
            systemImage="bubble.left.and.bubble.right"
            supportingText={t('feed.show_feed.subtitle')}
            value={settings.showFeed}
            onValueChange={(value) => dispatch(setShowFeed(value))}
          />
          {canExportHealth ? <HealthExportSwitch /> : undefined}
        </SegmentedGroup>

        {hasSetUpDeviceSync ? undefined : (
          <>
            <AppText variant="titleMedium" style={styles.topSpacing}>
              {t('device_sync.title')}
            </AppText>
            <SegmentedGroup>
              <SegmentedListLink
                testID="welcome-device-sync"
                label={t('onboarding.device_sync.label')}
                icon={DevicesIcon}
                systemImage="ipad.and.iphone"
                supportingText={t('onboarding.device_sync.subtitle')}
                onPress={() => void setUpDeviceSync()}
              />
            </SegmentedGroup>
          </>
        )}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }}>
      <View style={[styles.container]}>
        <Pager fill page={currentPage} onPageChange={setCurrentPage}>
          {renderCrashReportsPage()}
          {renderLocalizationPage()}
          {renderNotificationsAndFeedPage()}
        </Pager>

        <View style={styles.footer}>
          <View style={styles.buttonRow}>
            <NativeButton
              variant="text"
              label={t('generic.previous.button')}
              disabled={currentPage === 0}
              onPress={handlePrevious}
            />
            <NativeButton
              testID="welcome-next"
              label={currentPage === totalPages - 1 ? t('onboarding.get_started.button') : t('generic.next.button')}
              onPress={() => void handleNext()}
            />
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  pageContent: {
    flex: 1,
    marginTop: spacing.pageVerticalMargin,
  },
  headerSection: {
    marginBottom: spacing[8],
    alignItems: 'center',
  },
  pageTitle: {
    textAlign: 'center',
    marginBottom: spacing[2],
  },
  pageSubtitle: {
    textAlign: 'center',
    opacity: 0.7,
  },
  settingsSection: {
    flex: 1,
    paddingHorizontal: spacing.pageHorizontalMargin,
    gap: spacing[4],
  },
  sectionDescription: {
    opacity: 0.7,
  },
  topSpacing: {
    marginTop: spacing[6],
  },
  footer: {
    padding: spacing.pageHorizontalMargin,
    paddingBottom: spacing[8],
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing[4],
  },
});
