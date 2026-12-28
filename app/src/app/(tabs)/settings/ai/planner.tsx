import { spacing, useAppTheme } from '@/hooks/useAppTheme';

import { useTranslate } from '@tolgee/react';
import { Stack } from 'expo-router';
import { useRef, useState } from 'react';
import { FlatList, Platform, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { useDispatch } from 'react-redux';
import { NativeIconButton } from '@/components/foundation/native-icon-button';
import StopIcon from '@expo/material-symbols/stop.xml';
import SendIcon from '@expo/material-symbols/send.xml';
import Replay from '@expo/material-symbols/replay.xml';
import { PillTextField, pillTextFieldHeight } from '@/components/foundation/pill-text-field';
import { useAppSelector } from '@/store';
import {
  addMessage,
  ChatMessage,
  initChat,
  restartChat,
  selectIsLoadingAiPlannerMessage,
  stopAiGenerator,
} from '@/store/ai-planner';
import { uuid } from '@liftlog/models/utils/uuid';
import { useDistanceToScreenBottom } from '@/hooks/useDistanceToScreenBottom';
import { useMountEffect } from '@/hooks/useMountEffect';
import { usePageBottomInset } from '@/components/layout/inside-tabs';
import { SideSafeArea } from '@/components/layout/side-safe-area';
import { ChatBubble } from '@/components/ai-planner/chat-bubble';
import { ShareProgramButton } from '@/components/ai-planner/share-program-button';

const COMPOSER_GAP = spacing[2];

export default function AiPlanner() {
  const { t } = useTranslate();
  const { colors } = useAppTheme();
  const dispatch = useDispatch();
  const messages = useAppSelector((x) => x.aiPlanner.plannerChat);
  const isLoadingResponse = useAppSelector(selectIsLoadingAiPlannerMessage);
  // The server told us this app is out of date; block further input until updated.
  const isOutOfDate = messages.some((x) => x.type === 'updateRequired');
  const pageBottomInset = usePageBottomInset();
  const keyboard = useReanimatedKeyboardAnimation();
  const { ref, onLayout, distanceToScreenBottom } = useDistanceToScreenBottom();
  const listRef = useRef<FlatList>(null);
  const spaceBelowInput = distanceToScreenBottom + pageBottomInset + COMPOSER_GAP;
  const chatStyle = useAnimatedStyle(() => ({
    flex: 1,
    transform: [{ translateY: Math.min(0, keyboard.height.value + spaceBelowInput) }],
  }));

  useMountEffect(() => {
    dispatch(initChat());
  });

  const [messageText, setMessageText] = useState('');
  const sendMessage = (message: string) => {
    if (!isLoadingResponse && !isOutOfDate && message) {
      setMessageText('');
      dispatch(
        addMessage({
          from: 'User',
          message,
          id: uuid(),
          type: 'messageResponse',
        }),
      );
    }
  };
  const reset = () => dispatch(restartChat());

  return (
    <SideSafeArea>
      <View ref={ref} onLayout={onLayout} style={{ flex: 1, overflow: 'hidden' }}>
        <Stack.Screen
          options={{
            scrollEdgeEffects: { top: 'hidden' },
            headerBlurEffect: 'systemMaterial',
            title: t('ai.planner.title'),
          }}
        />
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button accessibilityLabel={t('ai.restart_chat.button')} onPress={reset}>
            <Stack.Toolbar.Icon sf="arrow.counterclockwise" {...(Platform.OS === 'ios' ? {} : { src: Replay })} />
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
        <Animated.View style={chatStyle}>
          <FlatList<ChatMessage>
            ref={listRef}
            style={{ flex: 1 }}
            keyboardDismissMode="interactive"
            automaticallyAdjustContentInsets={false}
            contentInsetAdjustmentBehavior="never"
            onContentSizeChange={() => listRef.current?.scrollToOffset({ offset: 0, animated: false })}
            data={messages}
            inverted
            contentContainerStyle={{
              gap: spacing[0.5],
              paddingHorizontal: spacing.pageHorizontalMargin,
              paddingTop: COMPOSER_GAP,
              paddingBottom: spacing.pageVerticalMargin,
            }}
            keyExtractor={(x) => x.id}
            renderItem={({ item, index }) => {
              const messageBelow = messages[index - 1]; // visually below (next in inverted list)
              const messageAbove = messages[index + 1]; // visually above (previous in inverted list)
              const isLastMessage = index === 0; // In inverted list, index 0 is the last (newest) message

              return (
                <ChatBubble
                  message={item}
                  sameSenderBelow={messageBelow?.from === item.from}
                  sameSenderAbove={messageAbove?.from === item.from}
                  isLastMessage={isLastMessage}
                />
              );
            }}
          />
          <View
            style={{
              backgroundColor: colors.pageBackground,
              paddingHorizontal: spacing.pageHorizontalMargin,
              paddingTop: COMPOSER_GAP,
              paddingBottom: pageBottomInset + COMPOSER_GAP,
              flexDirection: 'row',
              alignItems: 'flex-end',
            }}
          >
            <View style={{ height: pillTextFieldHeight, justifyContent: 'center' }}>
              <ShareProgramButton disabled={isLoadingResponse || isOutOfDate} />
            </View>

            <PillTextField
              value={messageText}
              readOnly={isOutOfDate}
              style={{ flex: 1 }}
              onChangeText={setMessageText}
              multiline
              placeholder={t('ai.type_your_message.placeholder')}
              accessibilityLabel={t('ai.type_your_message.placeholder')}
              onSubmitEditing={(e) => setMessageText(e.nativeEvent.text + '\n')}
              submitBehavior="submit"
              returnKeyType="default"
            />

            <View style={{ height: pillTextFieldHeight, flexDirection: 'row', alignItems: 'center' }}>
              {isLoadingResponse && (
                <NativeIconButton
                  variant="tonal"
                  icon={StopIcon}
                  systemImage="stop.fill"
                  label={t('ai.stop_generating.button')}
                  onPress={() => dispatch(stopAiGenerator())}
                />
              )}
              <NativeIconButton
                variant="tonal"
                icon={SendIcon}
                systemImage="paperplane.fill"
                mirrored
                disabled={isOutOfDate}
                label={t('ai.send_message.button')}
                onPress={() => sendMessage(messageText)}
              />
            </View>
          </View>
        </Animated.View>
      </View>
    </SideSafeArea>
  );
}
