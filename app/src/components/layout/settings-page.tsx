import FullHeightScrollView from '@/components/layout/full-height-scroll-view';
import { DocumentationRow } from '@/components/foundation/documentation-row';
import Form from '@/components/foundation/form';
import { PageCaption } from '@/components/foundation/page-caption';
import { Stack } from 'expo-router';
import { ReactNode, Ref } from 'react';
import type { ScrollViewInstance } from 'react-native';

export function SettingsPage(props: {
  title: string;
  caption?: string;
  /** A filename under `docs/`, which becomes a documentation row at the foot of the page. */
  docs?: string;
  actions?: ReactNode;
  scrollRef?: Ref<ScrollViewInstance>;
  modal?: boolean;
  centered?: boolean;
  avoidKeyboard?: boolean;
  children?: ReactNode;
}) {
  return (
    <FullHeightScrollView
      scrollRef={props.scrollRef}
      floatingChildren={props.actions}
      modal={props.modal}
      centered={props.centered}
      avoidKeyboard={props.avoidKeyboard}
    >
      <Stack.Screen options={{ title: props.title }} />
      {props.caption ? <PageCaption value={props.caption} /> : undefined}
      <Form>
        {props.children}
        {props.docs ? <DocumentationRow doc={props.docs} /> : undefined}
      </Form>
    </FullHeightScrollView>
  );
}
