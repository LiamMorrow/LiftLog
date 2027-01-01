import ProgramListPage from '@/app/(tabs)/settings/program-list';
import ExerciseManagerPage from '@/app/(tabs)/settings/manage-exercises';
import AppConfigurationPage from '@/app/(tabs)/settings/app-configuration';
import WorkoutConfigurationPage from '@/app/(tabs)/settings/workout-configuration';
import LocalizationPage from '@/app/(tabs)/settings/localization';
import NotificationsPage from '@/app/(tabs)/settings/notifications';
import FeedSettingsPage from '@/app/(tabs)/settings/feed';
import DeviceSyncPage from '@/app/(tabs)/settings/device-sync/index';
import BackendsPage from '@/app/(tabs)/settings/backends/index';
import BackupAndRestorePage from '@/app/(tabs)/settings/backup-and-restore/index';
import WhatsNew from '@/app/(tabs)/settings/whats-new';
import { NativeIcon } from '@/components/foundation/native-icon';
import OpenInBrowserIcon from '@expo/material-symbols/open_in_browser.xml';
import ChevronRightIcon from '@expo/material-symbols/chevron_right.xml';
import AssignmentIcon from '@expo/material-symbols/assignment.xml';
import BoltIcon from '@expo/material-symbols/bolt.xml';
import BugReportIcon from '@expo/material-symbols/bug_report.xml';
import DevicesIcon from '@expo/material-symbols/devices.xml';
import CampaignIcon from '@expo/material-symbols/campaign.xml';
import DirectionsRunIcon from '@expo/material-symbols/directions_run.xml';
import DnsIcon from '@expo/material-symbols/dns.xml';
import FitnessCenterIcon from '@expo/material-symbols/fitness_center.xml';
import ForumIcon from '@expo/material-symbols/forum.xml';
import InfoIcon from '@expo/material-symbols/info.xml';
import LanguageIcon from '@expo/material-symbols/language.xml';
import NotificationsIcon from '@expo/material-symbols/notifications.xml';
import SettingsBackupRestoreIcon from '@expo/material-symbols/settings_backup_restore.xml';
import SettingsIcon from '@expo/material-symbols/settings.xml';
import StarIcon from '@expo/material-symbols/star.xml';
import TerminalIcon from '@expo/material-symbols/terminal.xml';
import TranslateIcon from '@expo/material-symbols/translate.xml';
import { FormPage } from '@/components/layout/form-page';
import { TwoPane } from '@/components/layout/two-pane';
import { SegmentedGroup, SegmentListFormElement } from '@/components/foundation/segmented-list';
import { SegmentedListLink } from '@/components/foundation/segmented-list-link';
import { spacing, useAppTheme } from '@/hooks/useAppTheme';
import { useTranslate } from '@tolgee/react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Platform, View } from 'react-native';
import * as Application from 'expo-application';
import { useDispatch } from 'react-redux';
import { openUrl } from '@/utils/open-url';
import { useConfirm } from '@/hooks/useConfirm';
import { copyLogs } from '@/store/app';
import { useAppSelector } from '@/store';
import { selectHasUnseenWhatsNew } from '@/store/settings';

const panePages = {
  'program-list': ProgramListPage,
  'manage-exercises': ExerciseManagerPage,
  'app-configuration': AppConfigurationPage,
  'workout-configuration': WorkoutConfigurationPage,
  localization: LocalizationPage,
  notifications: NotificationsPage,
  feed: FeedSettingsPage,
  'device-sync': DeviceSyncPage,
  backends: BackendsPage,
  'backup-and-restore': BackupAndRestorePage,
  'whats-new': WhatsNew,
};

type PanePageName = keyof typeof panePages;

function isPanePageName(name: string | undefined): name is PanePageName {
  return name !== undefined && Object.hasOwn(panePages, name);
}

export default function SettingsPageIndex() {
  const { page } = useLocalSearchParams<{ page?: string }>();
  const selectedPage = isPanePageName(page) ? page : 'program-list';
  const SelectedPage = panePages[selectedPage];

  return (
    <TwoPane
      side={<SettingsMenu selectedPage={selectedPage} />}
      main={(isSplit) => (isSplit ? <SelectedPage /> : <SettingsMenu />)}
    />
  );
}

function SettingsMenu({ selectedPage }: { selectedPage?: PanePageName }) {
  const { t } = useTranslate();
  const { colors } = useAppTheme();
  const { push, setParams } = useRouter();
  const linkTo = (page: PanePageName) => ({
    isSelected: page === selectedPage,
    onPress: () => (selectedPage ? setParams({ page }) : push(`/settings/${page}`)),
  });
  const confirm = useConfirm();
  const dispatch = useDispatch();
  const hasUnseenWhatsNew = useAppSelector(selectHasUnseenWhatsNew);

  const doCopyLogs = () => {
    dispatch(copyLogs());
  };

  const appVersion = Application.nativeApplicationVersion ?? Application.nativeBuildVersion ?? 'Unknown';

  const bugReportUrl = `https://github.com/LiamMorrow/LiftLog/issues/new?assignees=&labels=bug&projects=&template=bug_report.yaml&app-version=${encodeURIComponent(appVersion)}&platform=${Platform.OS}&os-version=${Platform.Version}`;

  const externalLink = <NativeIcon icon={OpenInBrowserIcon} systemImage="arrow.up.right.square" size={20} />;

  return (
    <FormPage title={selectedPage ? undefined : t('settings.settings.title')}>
      <SegmentedGroup>
        <SegmentedListLink
          label={t('plan.manage.title')}
          icon={AssignmentIcon}
          systemImage="doc.text"
          {...linkTo('program-list')}
        />
        <SegmentedListLink
          label={t('exercise.manage.button')}
          icon={DirectionsRunIcon}
          systemImage="figure.run"
          {...linkTo('manage-exercises')}
        />
        <SegmentedListLink
          label={t('ai.planner.title')}
          icon={BoltIcon}
          systemImage="bolt"
          onPress={() => push('/settings/ai/planner')}
        />
      </SegmentedGroup>

      <SegmentedGroup>
        <SegmentedListLink
          testID="appConfiguration"
          label={t('settings.app_configuration.title')}
          icon={SettingsIcon}
          systemImage="gearshape"
          {...linkTo('app-configuration')}
        />
        <SegmentedListLink
          testID="workoutConfiguration"
          label={t('settings.workout_configuration.title')}
          icon={FitnessCenterIcon}
          systemImage="dumbbell"
          {...linkTo('workout-configuration')}
        />
        <SegmentedListLink
          testID="localization"
          label={t('settings.localisation.title')}
          icon={LanguageIcon}
          systemImage="globe"
          {...linkTo('localization')}
        />
        <SegmentedListLink
          label={t('settings.notifications.title')}
          icon={NotificationsIcon}
          systemImage="bell"
          {...linkTo('notifications')}
        />
        <SegmentedListLink
          label={t('settings.feed.title')}
          icon={ForumIcon}
          systemImage="bubble.left.and.bubble.right"
          {...linkTo('feed')}
        />
      </SegmentedGroup>

      <SegmentedGroup>
        <SegmentedListLink
          testID="deviceSync"
          label={t('device_sync.title')}
          icon={DevicesIcon}
          systemImage="ipad.and.iphone"
          {...linkTo('device-sync')}
        />
        <SegmentedListLink
          label={t('backends.title')}
          icon={DnsIcon}
          systemImage="server.rack"
          {...linkTo('backends')}
        />
        <SegmentedListLink
          label={t('backup.export_backup_restore.title')}
          icon={SettingsBackupRestoreIcon}
          systemImage="clock.arrow.circlepath"
          {...linkTo('backup-and-restore')}
        />
      </SegmentedGroup>

      <SegmentedGroup>
        <SegmentListFormElement
          label={t('settings.feature_request.title')}
          icon={StarIcon}
          systemImage="star"
          onPress={() => openUrl('https://github.com/LiamMorrow/LiftLog/discussions')}
          right={externalLink}
        />
        <SegmentListFormElement
          label={t('settings.bug_report.title')}
          icon={BugReportIcon}
          systemImage="ladybug"
          onPress={() => openUrl(bugReportUrl)}
          right={externalLink}
        />
        <SegmentListFormElement
          label={t('settings.copy_logs.title')}
          icon={TerminalIcon}
          systemImage="apple.terminal"
          onPress={doCopyLogs}
        />
        <SegmentListFormElement
          label={t('settings.translation.title')}
          icon={TranslateIcon}
          systemImage="character.bubble"
          onPress={() => openUrl('https://translate.liftlog.online')}
          right={externalLink}
        />
      </SegmentedGroup>

      <SegmentedGroup>
        <SegmentListFormElement
          label={t('whats_new.title')}
          icon={CampaignIcon}
          systemImage="megaphone"
          {...linkTo('whats-new')}
          right={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[2] }}>
              {hasUnseenWhatsNew ? (
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.error }} />
              ) : undefined}
              <NativeIcon
                icon={ChevronRightIcon}
                systemImage="chevron.right"
                size={20}
                mirrored
                color={colors.onSurfaceVariant}
              />
            </View>
          }
        />
        <SegmentListFormElement
          label={t('settings.app_info.title')}
          icon={InfoIcon}
          systemImage="info.circle"
          onPress={() =>
            confirm({
              title: t('settings.app_info.title'),
              message: t('settings.app_info.body', { version: appVersion }),
              okText: 'GitHub',
              cancelText: t('generic.close.button'),
              onOk: () => openUrl('https://github.com/LiamMorrow/LiftLog'),
            })
          }
        />
      </SegmentedGroup>
    </FormPage>
  );
}
