import { NativeButton } from '@/components/foundation/native-button';
import { usePageBottomInset } from '@/components/layout/inside-tabs';
import { useMarginUnderRail } from '@/components/layout/rail-layout';
import { spacing, useAppTheme } from '@/hooks/useAppTheme';
import { useDistanceToScreenBottom } from '@/hooks/useDistanceToScreenBottom';
import { useIsLandscape } from '@/hooks/useWindowLayout';
import { useTranslate } from '@tolgee/react';
import {
  Children,
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  Animated,
  BackHandler,
  Dimensions,
  Easing,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  useAnimatedValue,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import {
  AndroidSoftInputModes,
  KeyboardAwareScrollView,
  KeyboardController,
  useReanimatedKeyboardAnimation,
} from 'react-native-keyboard-controller';
import Reanimated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/foundation/app-text';
import { KeyboardDoneButtonContext } from '@/components/foundation/editors/number-inputs';

interface DockEntry {
  id: string;
  pane: ReactNode;
  close: () => void;
}

function createEditDockStore() {
  let entry: DockEntry | undefined;
  let slotCount = 0;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());
  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    get: () => entry,
    getDocked: () => (slotCount > 0 ? undefined : entry),
    addSlot: () => {
      slotCount += 1;
      emit();
      return () => {
        slotCount -= 1;
        emit();
      };
    },
    show: (next: DockEntry) => {
      const previous = entry;
      entry = next;
      if (previous && previous.id !== next.id) {
        previous.close();
      }
      emit();
    },
    hide: (id: string) => {
      if (entry?.id === id) {
        entry = undefined;
        emit();
      }
    },
  };
}

type EditDockStore = ReturnType<typeof createEditDockStore>;

const EditDockContext = createContext<EditDockStore | undefined>(undefined);

const EditorPlacementContext = createContext<'dock' | 'slot'>('dock');

/** Whether an editor has to save height by putting its fields side by side. */
export function useIsEditorInRow() {
  const placement = useContext(EditorPlacementContext);
  const isLandscape = useIsLandscape();
  return placement === 'dock' && isLandscape;
}

export function EditDockProvider(props: { children: ReactNode }) {
  const [store] = useState(createEditDockStore);
  const dockedEntry = useSyncExternalStore(store.subscribe, store.getDocked);
  return (
    <EditDockContext value={store}>
      <View style={{ flex: 1 }}>
        <View
          style={{ flex: 1 }}
          pointerEvents={dockedEntry ? 'none' : 'auto'}
          importantForAccessibility={dockedEntry ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={!!dockedEntry}
        >
          {props.children}
        </View>
        <EditDockOverlay />
      </View>
    </EditDockContext>
  );
}

/** Hides its children while an editor is docked over them. An editor in a slot leaves them showing. */
export function EditDockHost(props: { children: ReactNode }) {
  const store = useContext(EditDockContext);
  const entry = useSyncExternalStore(store?.subscribe ?? noSubscribe, () => store?.getDocked());
  return (
    <View
      style={{ opacity: entry ? 0 : 1, pointerEvents: entry ? 'none' : 'auto' }}
      importantForAccessibility={entry ? 'no-hide-descendants' : 'auto'}
      accessibilityElementsHidden={!!entry}
    >
      {props.children}
    </View>
  );
}

/** Shows the open editor in place of its children, and the page stays usable while the editor is open. */
export function EditDockSlot(props: { children: ReactNode }) {
  const store = useContext(EditDockContext);
  const entry = useSyncExternalStore(store?.subscribe ?? noSubscribe, () => store?.get());
  const pageBottomInset = usePageBottomInset();

  useLayoutEffect(() => store?.addSlot(), [store]);

  if (!entry) {
    return props.children;
  }
  return (
    <EditorPlacementContext value="slot">
      <KeyboardAwareScrollView
        key={entry.id}
        bottomOffset={spacing[32]}
        keyboardShouldPersistTaps="always"
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: spacing.pageHorizontalMargin,
          paddingTop: spacing.sectionGap,
          paddingBottom: spacing.sectionGap + pageBottomInset,
        }}
      >
        {entry.pane}
      </KeyboardAwareScrollView>
    </EditorPlacementContext>
  );
}

function EditDockOverlay() {
  const store = useContext(EditDockContext);
  const entry = useSyncExternalStore(store?.subscribe ?? noSubscribe, () => store?.get());
  const dockedEntry = useSyncExternalStore(store?.subscribe ?? noSubscribe, () => store?.getDocked());
  const { colors } = useAppTheme();
  const { t } = useTranslate();
  const { ref, onLayout, distanceToScreenBottom } = useDistanceToScreenBottom();
  const isOpen = dockedEntry !== undefined;

  useFocusEffect(disableKeyboardWindowPan);

  useFocusEffect(() => {
    if (!entry) {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      Keyboard.dismiss();
      entry.close();
      return true;
    });
    return () => subscription.remove();
  });

  useEffect(() => {
    if (!dockedEntry || Platform.OS !== 'android') {
      return;
    }
    const subscription = Keyboard.addListener('keyboardDidHide', dockedEntry.close);
    return () => subscription.remove();
  }, [dockedEntry]);

  const keyboard = useReanimatedKeyboardAnimation();
  const insets = useSafeAreaInsets();
  const marginUnderRail = useMarginUnderRail();
  const restingLift = usePageBottomInset();
  const liftAboveKeyboard = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.min(-restingLift, keyboard.height.value + distanceToScreenBottom) }],
  }));

  const progress = useAnimatedValue(0);
  const [paneHeight, setPaneHeight] = useState(() => Dimensions.get('window').height);
  const [previousDockedEntry, setPreviousDockedEntry] = useState(dockedEntry);
  const [closingPane, setClosingPane] = useState<ReactNode>();
  if (dockedEntry !== previousDockedEntry) {
    setPreviousDockedEntry(dockedEntry);
    setClosingPane(entry ? undefined : previousDockedEntry?.pane);
  }
  const pane = dockedEntry?.pane ?? closingPane;

  useEffect(() => {
    if (isOpen) {
      progress.setValue(0);
    }
    const animation = Animated.timing(progress, {
      toValue: isOpen ? 1 : 0,
      duration: isOpen ? 250 : 200,
      easing: isOpen ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    const frame = requestAnimationFrame(() => {
      animation.start(({ finished }) => {
        if (finished && !isOpen) {
          setClosingPane(undefined);
        }
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      animation.stop();
    };
  }, [isOpen, progress]);

  return (
    <View
      ref={ref}
      onLayout={onLayout}
      style={[StyleSheet.absoluteFill, { pointerEvents: isOpen ? 'box-none' : 'none' }]}
      accessibilityViewIsModal={isOpen}
      onAccessibilityEscape={() => {
        Keyboard.dismiss();
        entry?.close();
      }}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: progress, backgroundColor: colors.scrim + '33' }]}>
        <Pressable
          testID="edit-dock-dismiss"
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel={t('generic.close.button')}
          onPress={() => {
            Keyboard.dismiss();
            entry?.close();
          }}
        />
      </Animated.View>
      <Reanimated.View
        style={[
          {
            position: 'absolute',
            left: insets.left + marginUnderRail,
            right: insets.right,
            bottom: 0,
            pointerEvents: 'box-none',
          },
          liftAboveKeyboard,
        ]}
      >
        {pane ? (
          <Animated.View
            onLayout={(e) => setPaneHeight(e.nativeEvent.layout.height)}
            style={{
              pointerEvents: isOpen ? 'box-none' : 'none',
              opacity: progress,
              transform: [
                {
                  translateY: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [paneHeight + restingLift + distanceToScreenBottom, 0],
                  }),
                },
              ],
            }}
          >
            {pane}
          </Animated.View>
        ) : undefined}
      </Reanimated.View>
    </View>
  );
}

const noSubscribe = () => () => {};

function disableKeyboardWindowPan() {
  KeyboardController.setInputMode(AndroidSoftInputModes.SOFT_INPUT_ADJUST_NOTHING);
  return () => KeyboardController.setDefaultMode();
}

export function DockedEditor(props: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  actions?: (close: () => void) => ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const store = useContext(EditDockContext);
  const id = useId();
  const close = () => {
    Keyboard.dismiss();
    props.onClose();
  };
  const pane = props.open ? (
    <EditPane title={props.title} subtitle={props.subtitle} actions={props.actions?.(close)} onDone={close}>
      {typeof props.children === 'function' ? props.children(close) : props.children}
    </EditPane>
  ) : undefined;

  useLayoutEffect(() => {
    if (pane) {
      store?.show({ id, pane, close: props.onClose });
    } else {
      store?.hide(id);
    }
  });
  useEffect(() => () => store?.hide(id), [store, id]);

  return null;
}

function EditPane(props: {
  title: string;
  subtitle: string | undefined;
  actions: ReactNode;
  onDone: () => void;
  children: ReactNode;
}) {
  const { colors } = useAppTheme();
  const { t } = useTranslate();
  const isInRow = useIsEditorInRow();
  const isInSlot = useContext(EditorPlacementContext) === 'slot';

  const buttons = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: spacing[2],
      }}
    >
      {props.actions}
      <NativeButton testID="edit-dock-done" label={t('generic.done.button')} onPress={props.onDone} />
    </View>
  );
  const editors = isInRow ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing[4] }}>
      {Children.toArray(props.children).map((child, index) => (
        <View key={index} style={{ flex: 1 }}>
          {child}
        </View>
      ))}
    </View>
  ) : (
    props.children
  );
  return (
    <View
      testID="edit-dock"
      style={{
        backgroundColor: colors.surfaceContainer,
        borderTopLeftRadius: spacing[4],
        borderTopRightRadius: spacing[4],
        borderBottomLeftRadius: isInSlot ? spacing[4] : 0,
        borderBottomRightRadius: isInSlot ? spacing[4] : 0,
        borderTopWidth: isInSlot ? 0 : StyleSheet.hairlineWidth,
        borderColor: colors.outlineVariant,
        paddingVertical: spacing[4],
        paddingHorizontal: isInSlot ? spacing[3] : spacing[4],
        gap: isInSlot ? spacing[4] : spacing[2],
      }}
    >
      {Platform.OS === 'ios' && !isInSlot ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: -spacing[8],
            height: spacing[8],
            backgroundColor: colors.surfaceContainer,
          }}
        />
      ) : undefined}
      <View>
        <AppText variant="titleMedium" numberOfLines={1}>
          {props.title}
        </AppText>
        {props.subtitle ? (
          <AppText variant="bodySmall" numberOfLines={1} style={{ color: colors.onSurfaceVariant }}>
            {props.subtitle}
          </AppText>
        ) : undefined}
      </View>
      <KeyboardDoneButtonContext value={false}>{editors}</KeyboardDoneButtonContext>
      {buttons}
    </View>
  );
}
