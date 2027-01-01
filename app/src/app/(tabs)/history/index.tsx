import { Card, CardContent } from '@/components/foundation/card';
import { useConfirm } from '@/hooks/useConfirm';
import EmptyInfo from '@/components/foundation/empty-info';
import { NativeIconButton } from '@/components/foundation/native-icon-button';
import ShareIcon from '@expo/material-symbols/share.xml';
import LinkIcon from '@expo/material-symbols/link.xml';
import NotesIcon from '@expo/material-symbols/notes.xml';
import Menu from '@/components/foundation/menu';
import PlayCircleIcon from '@expo/material-symbols/play_circle.xml';
import EditIcon from '@expo/material-symbols/edit.xml';
import AddIcon from '@expo/material-symbols/add.xml';
import { NativeButton } from '@/components/foundation/native-button';
import DeleteIcon from '@expo/material-symbols/delete.xml';
import FullHeightScrollView from '@/components/layout/full-height-scroll-view';
import { PageList } from '@/components/layout/page-list';
import { TwoPane } from '@/components/layout/two-pane';
import { HistoryActivityCalendar } from '@/components/history/history-activity-calendar';
import { PrStrip } from '@/components/exercises/pr-badges';
import { WhoElseTrained } from '@/components/feed/who-else-trained';
import { ReactionSummary } from '@/components/feed/reaction-summary';
import LimitedHtml from '@/components/foundation/limited-html';
import { formatSessionAsText } from '@/components/session-summary/format-exercise-summary';
import SessionSummary from '@/components/session-summary/session-summary';
import SessionSummaryTitle from '@/components/session-summary/session-summary-title';
import SplitCardControl from '@/components/foundation/split-card-control';
import { useStreakToolbarItem } from '@/components/history/streak-toolbar-item';
import { AppText } from '@/components/foundation/app-text';
import { SectionHeader } from '@/components/foundation/section-header';
import TouchableRipple from '@/components/foundation/touchable-ripple';
import { spacing, useAppTheme } from '@/hooks/useAppTheme';
import { Session } from '@liftlog/models/session-models';
import { useAppSelector } from '@/store';
import { shareString } from '@/store/app';
import { OwnHistoryProvider, useOwnHistory } from '@/components/history/own-history-provider';
import { useSessionsQuery } from '@/hooks/useSessionsQuery';
import { readSessionsBetween } from '@liftlog/database/sessions';
import { TemporalComparer } from '@liftlog/models/comparers';
import Enumerable from 'linq';
import { addUnpublishedSessionId, encryptAndShare, removeReactionsForEvents } from '@/store/feed';
import { deleteStoredSession, getSessionReferenceTime, openSession, putStoredSession } from '@/store/stored-sessions';
import { uuid } from '@liftlog/models/utils/uuid';
import { LocalDate, YearMonth } from '@js-joda/core';
import { useTranslate } from '@tolgee/react';
import { Stack, useRouter } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { View } from 'react-native';
import { NativeIcon } from '@/components/foundation/native-icon';
import CloseIcon from '@expo/material-symbols/close.xml';
import { useDispatch } from 'react-redux';
import { useFormatDate } from '@/hooks/useFormatDate';
import { useConfirmReplaceWorkout } from '@/hooks/useConfirmReplaceWorkout';
import { useStartWorkout } from '@/hooks/useStartWorkout';
import { SharedSession } from '@liftlog/models/feed-models';

const noSessions: Session[] = [];

export default function HistoryPage() {
  return (
    <OwnHistoryProvider>
      <History />
    </OwnHistoryProvider>
  );
}

function History() {
  const { t } = useTranslate();
  const { colors } = useAppTheme();
  const dispatch = useDispatch();
  const formatDate = useFormatDate();
  const [currentYearMonth, setCurrentYearMonth] = useState(YearMonth.now());
  const showBodyweight = useAppSelector((x) => x.settings.showBodyweight);
  const latesBodyweight = useAppSelector((x) =>
    x.program.upcomingSessions.map((x) => x.at(0)?.bodyweight).unwrapOr(undefined),
  );
  const [selectedDate, setSelectedDate] = useState<LocalDate>();
  const listedYearMonth = useDeferredValue(currentYearMonth);
  const listedDate = useDeferredValue(selectedDate);
  const from = listedDate ?? listedYearMonth.atDay(1);
  const to = listedDate ?? listedYearMonth.atEndOfMonth();
  const visibleSessions =
    useSessionsQuery(
      (db) =>
        Enumerable.from(readSessionsBetween(db, from, to))
          .orderByDescending((x) => getSessionReferenceTime(x), TemporalComparer)
          .toArray(),
      `${from.toString()}:${to.toString()}`,
    ) ?? noSessions;
  const { streak: streakStats, personalRecords } = useOwnHistory();
  const listedMonthName = formatDate(listedYearMonth.atDay(1), { month: 'long' });
  const streakToolbarItem = useStreakToolbarItem(streakStats);
  const { push } = useRouter();
  const confirmReplaceWorkout = useConfirmReplaceWorkout();
  const startWorkoutSession = useStartWorkout();
  const onSelectSession = (session: Session) => {
    dispatch(openSession(session));
    push(`/history/edit?sessionId=${encodeURIComponent(session.id)}`);
  };
  const createSessionAtDate = (date: LocalDate) => {
    const newSession = Session.freeformSession(date, latesBodyweight);
    dispatch(putStoredSession(newSession));
    onSelectSession(newSession);
  };
  const confirm = useConfirm();
  const deleteWorkout = (session: Session) =>
    confirm({
      title: t('workout.delete.confirm.title'),
      message: t('workout.delete.confirm.body', {
        sessionName: session.blueprint.name,
        date: formatDate(session.date, { day: 'numeric', month: 'long', year: 'numeric' }),
      }),
      okText: t('generic.delete.button'),
      destructive: true,
      onOk: () => {
        dispatch(deleteStoredSession(session.id));
        dispatch(addUnpublishedSessionId(session.id));
        dispatch(removeReactionsForEvents([session.id]));
      },
    });

  const startWorkout = (session: Session) => {
    const newSession = session.withNothingCompleted().with({
      date: LocalDate.now(),
      id: uuid(),
      bodyweight: showBodyweight ? session.bodyweight : undefined,
    });
    confirmReplaceWorkout(newSession, () => {
      startWorkoutSession(newSession);
      push('/(tabs)/(session)/session', { withAnchor: true });
    });
  };
  const shareAsText = (session: Session) => {
    dispatch(
      shareString({
        title: t('workout.shared_item.title'),
        value: formatSessionAsText(session, {
          date: formatDate(session.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
          bodyweightLabel: t('exercise.short_bodyweight.label'),
          footer: t('workout.shared_text.powered_by.label'),
        }),
      }),
    );
  };
  const shareLink = (session: Session) => {
    dispatch(
      encryptAndShare({
        item: new SharedSession(session),
        title: t('workout.shared_item.title'),
      }),
    );
  };
  const calendar = (
    <HistoryActivityCalendar
      currentYearMonth={currentYearMonth}
      selectedDate={selectedDate}
      onMonthChange={(yearMonth) => {
        setCurrentYearMonth(yearMonth);
        setSelectedDate(undefined);
      }}
      onDateToggle={(date) => setSelectedDate((current) => (current?.isEqual(date) ? undefined : date))}
    />
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: t('generic.history.title'),
        }}
      />
      <Stack.Toolbar placement="right">{streakToolbarItem}</Stack.Toolbar>
      <TwoPane
        side={<FullHeightScrollView>{calendar}</FullHeightScrollView>}
        main={(isSplit) => (
          <PageList
            testID="history-list"
            data={visibleSessions}
            keyExtractor={(session) => session.id}
            rows="cards"
            header={
              <View style={{ gap: spacing.sectionGap, marginBottom: spacing[2] }}>
                {isSplit ? undefined : calendar}
                {selectedDate ? (
                  <View style={{ gap: spacing[1] }}>
                    <SelectedDayChip date={selectedDate} onClear={() => setSelectedDate(undefined)} />
                    <WhoElseTrained date={selectedDate} />
                  </View>
                ) : (
                  visibleSessions.length > 0 && (
                    <SectionHeader
                      title={
                        visibleSessions.length === 1
                          ? t('history.month.workouts.one', { month: listedMonthName })
                          : t('history.month.workouts.other', {
                              count: visibleSessions.length.toString(),
                              month: listedMonthName,
                            })
                      }
                    />
                  )
                )}
              </View>
            }
            renderItem={({ item: session }) => (
              <Card
                actions={
                  <>
                    <Menu
                      trigger={{
                        icon: ShareIcon,
                        systemImage: 'square.and.arrow.up',
                        colors: { content: colors.primary },
                        label: t('workout.share_workout.button'),
                        testID: 'history-share-workout',
                      }}
                      items={[
                        {
                          label: t('workout.share_as_text.button'),
                          icon: NotesIcon,
                          systemImage: 'text.alignleft',
                          onPress: () => shareAsText(session),
                        },
                        {
                          label: t('generic.share_link.button'),
                          icon: LinkIcon,
                          systemImage: 'link',
                          onPress: () => shareLink(session),
                        },
                      ]}
                    />
                    <NativeIconButton
                      icon={PlayCircleIcon}
                      systemImage="play.circle"
                      colors={{ content: colors.primary }}
                      label={t('workout.start_this.button')}
                      onPress={() => startWorkout(session)}
                    />
                    <NativeIconButton
                      icon={DeleteIcon}
                      systemImage="trash"
                      colors={{ content: colors.primary }}
                      label={t('generic.delete.button')}
                      onPress={() => deleteWorkout(session)}
                    />
                    <NativeButton
                      icon={EditIcon}
                      systemImage="pencil"
                      testID="history-edit-workout"
                      label={t('workout.edit.button')}
                      onPress={() => onSelectSession(session)}
                    />
                  </>
                }
              >
                <CardContent>
                  <SplitCardControl
                    titleContent={<SessionSummaryTitle showDate session={session} />}
                    mainContent={
                      <View style={{ gap: spacing[3] }}>
                        <SessionSummary isFilled showWeight showSets session={session} />
                        <PrStrip records={personalRecords.get(session.id)} scope="history" />
                      </View>
                    }
                  />
                  <ReactionSummary eventId={session.id} />
                </CardContent>
              </Card>
            )}
            empty={
              listedDate ? (
                <View style={{ gap: spacing[4], alignItems: 'center' }}>
                  <EmptyInfo>
                    <LimitedHtml
                      value={t('history.calendar.no_sessions_on_day.message', {
                        date: formatDate(listedDate, { day: 'numeric', month: 'long' }),
                      })}
                    />
                  </EmptyInfo>
                  <NativeButton
                    icon={AddIcon}
                    systemImage="plus"
                    testID="history-add-workout-on-day"
                    label={t('history.calendar.add_workout.button')}
                    onPress={() => createSessionAtDate(listedDate)}
                  />
                </View>
              ) : (
                <EmptyInfo>
                  <LimitedHtml
                    value={t('workout.no_sessions_in_month.message', {
                      month: formatDate(listedYearMonth.atDay(1), {
                        month: 'long',
                      }),
                    })}
                  />
                </EmptyInfo>
              )
            }
          />
        )}
      />
    </>
  );
}

function SelectedDayChip({ date, onClear }: { date: LocalDate; onClear: () => void }) {
  const { t } = useTranslate();
  const { colors } = useAppTheme();
  const formatDate = useFormatDate();

  return (
    <View
      style={{
        alignSelf: 'flex-start',
        borderRadius: 8,
        overflow: 'hidden',
        backgroundColor: colors.secondaryContainer,
      }}
    >
      <TouchableRipple
        onPress={onClear}
        accessibilityRole="button"
        accessibilityHint={t('history.calendar.clear_day.button')}
        testID="history-clear-day"
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing[1],
            height: 32,
            paddingLeft: spacing[3],
            paddingRight: spacing[2],
          }}
        >
          <AppText variant="labelLarge" color="onSecondaryContainer">
            {formatDate(date, {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: date.year() !== LocalDate.now().year() ? 'numeric' : undefined,
            })}
          </AppText>
          <NativeIcon icon={CloseIcon} systemImage="xmark" size={18} color={colors.onSecondaryContainer} />
        </View>
      </TouchableRipple>
    </View>
  );
}
