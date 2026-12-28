import { spacing } from '@/hooks/useAppTheme';
import { Children, type ReactNode } from 'react';
import { View } from 'react-native';

/** Tiles of the same width. The tiles in a last row that isn't full are as wide as the tiles above. */
export function TileGrid({ columns, children }: { columns: number; children: ReactNode }) {
  const tiles = Children.toArray(children);
  const rows = Array.from({ length: Math.ceil(tiles.length / columns) }, (_, row) =>
    Array.from({ length: columns }, (_, column) => tiles[row * columns + column]),
  );

  return (
    <View style={{ gap: spacing[2] }}>
      {rows.map((row, rowIndex) => (
        <View key={rowIndex} style={{ flexDirection: 'row', gap: spacing[2] }}>
          {row.map((tile, column) => (
            <View key={column} style={{ flex: 1 }}>
              {tile}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
