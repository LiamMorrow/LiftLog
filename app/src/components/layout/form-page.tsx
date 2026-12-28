import FullHeightScrollView from '@/components/layout/full-height-scroll-view';
import { AppText } from '@/components/foundation/app-text';
import { DocumentationRow } from '@/components/foundation/documentation-row';
import LimitedHtml from '@/components/foundation/limited-html';
import { Stack } from 'expo-router';
import { ReactNode, Ref } from 'react';
import type { ScrollViewInstance } from 'react-native';

/** A page of settings or editors, which are too narrow to use the whole width of a tablet. */
export function FormPage(props: {
  /** Leave out when a page in another pane sets the title. */
  title?: string;
  caption?: string;
  /** A filename under `docs/`, which becomes a documentation row at the foot of the page. */
  docs?: string;
  actions?: ReactNode;
  scrollRef?: Ref<ScrollViewInstance>;
  centered?: boolean;
  avoidKeyboard?: boolean;
  children?: ReactNode;
}) {
  return (
    <FullHeightScrollView
      narrow
      scrollRef={props.scrollRef}
      floatingChildren={props.actions}
      centered={props.centered}
      avoidKeyboard={props.avoidKeyboard}
    >
      {props.title ? <Stack.Screen options={{ title: props.title }} /> : undefined}
      {props.caption ? (
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          <LimitedHtml value={props.caption} />
        </AppText>
      ) : undefined}
      {props.children}
      {props.docs ? <DocumentationRow doc={props.docs} /> : undefined}
    </FullHeightScrollView>
  );
}
