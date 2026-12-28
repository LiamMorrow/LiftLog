import { Card, CardContent } from '@/components/foundation/card';
import { spacing } from '@/hooks/useAppTheme';
import { Key, ReactElement, ReactNode, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

const minCardWidth = 340;
const gap = spacing[2];

interface CardGridProps<T> {
  items: readonly T[];
  renderItemContent: (item: T, index: number) => ReactElement;
  renderItemActions?: (item: T, index: number) => ReactElement;
  keySelector?: (item: T) => Key;
  emptyTemplate?: ReactNode;
}

/** Cards in as many columns as fit the width of the grid. A single card fills the row. */
export function CardGrid<T>({
  items,
  renderItemContent,
  renderItemActions,
  keySelector,
  emptyTemplate,
}: CardGridProps<T>) {
  const { width: windowWidth } = useWindowDimensions();
  const [gridWidth, setGridWidth] = useState(windowWidth);
  const columnsThatFit = Math.max(1, Math.floor(gridWidth / (minCardWidth + gap)));
  const columns = Math.min(columnsThatFit, items.length);

  if (!items.length) {
    return emptyTemplate;
  }

  return (
    <View
      onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: gap, marginHorizontal: -gap / 2 }}
    >
      {items.map((item, index) => (
        <View key={keySelector?.(item) ?? index} style={{ width: `${100 / columns}%`, paddingHorizontal: gap / 2 }}>
          <Card style={{ flexGrow: 1, justifyContent: 'space-between' }} actions={renderItemActions?.(item, index)}>
            <CardContent>{renderItemContent(item, index)}</CardContent>
          </Card>
        </View>
      ))}
    </View>
  );
}
