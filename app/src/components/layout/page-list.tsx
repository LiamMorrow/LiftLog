import { SegmentedListItem } from '@/components/foundation/segmented-list';
import { PageFrame } from '@/components/layout/page-frame';
import { spacing } from '@/hooks/useAppTheme';
import { LegendList, type LegendListRenderItemProps } from '@legendapp/list/react-native';
import { type ReactElement, type ReactNode } from 'react';
import { type ScrollViewProps, View } from 'react-native';

interface PageListProps<Item> {
  data: readonly Item[];
  keyExtractor: (item: Item, index: number) => string;
  /** Items render again when the identity of this function changes. */
  renderItem: (props: LegendListRenderItemProps<Item>) => ReactNode;
  header?: ReactElement;
  footer?: ReactElement;
  /** Shown below the header when `data` is empty. */
  empty?: ReactElement;
  /** Spaces the items as cards, or joins the items into one segmented list. Leave out for items that space themselves. */
  rows?: 'cards' | 'segmented';
  estimatedItemSize?: number;
  recycleItems?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  keyboardShouldPersistTaps?: ScrollViewProps['keyboardShouldPersistTaps'];
  floatingChildren?: ReactNode;
  /** Limits the header and the items to a width that is easy to read across on a tablet. */
  narrow?: boolean;
  testID?: string;
}

const rowGaps = { cards: spacing[2], segmented: spacing[0.5] };

/** A page whose content is one virtualized list. */
export function PageList<Item>({
  data,
  keyExtractor,
  renderItem,
  header,
  footer,
  empty,
  rows,
  estimatedItemSize,
  recycleItems,
  refreshing,
  onRefresh,
  keyboardShouldPersistTaps,
  floatingChildren,
  narrow,
  testID,
}: PageListProps<Item>) {
  const renderRow = (props: LegendListRenderItemProps<Item>) =>
    rows === 'segmented' ? (
      <SegmentedListItem isFirst={props.index === 0} isLast={props.index === data.length - 1}>
        {renderItem(props)}
      </SegmentedListItem>
    ) : (
      renderItem(props)
    );

  return (
    <PageFrame floatingChildren={floatingChildren} narrow={narrow}>
      {(contentStyle) => (
        <LegendList
          testID={testID}
          contentInsetAdjustmentBehavior="automatic"
          maintainVisibleContentPosition={false}
          data={data}
          extraData={renderRow}
          keyExtractor={keyExtractor}
          renderItem={renderRow}
          estimatedItemSize={estimatedItemSize}
          recycleItems={recycleItems}
          refreshing={refreshing}
          onRefresh={onRefresh}
          keyboardShouldPersistTaps={keyboardShouldPersistTaps}
          ListHeaderComponent={header}
          ListFooterComponent={footer}
          ListEmptyComponent={empty}
          ItemSeparatorComponent={() => <View style={{ height: rows ? rowGaps[rows] : 0 }} />}
          contentContainerStyle={contentStyle}
        />
      )}
    </PageFrame>
  );
}
