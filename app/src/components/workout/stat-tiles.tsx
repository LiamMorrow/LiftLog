import { AppText } from '@/components/foundation/app-text';
import { Card } from '@/components/foundation/card';
import { TileGrid } from '@/components/foundation/tile-grid';
import { ColorChoice, spacing, useAppTheme } from '@/hooks/useAppTheme';
import { ReactNode } from 'react';
import { View } from 'react-native';

export interface StatTile {
  key: string;
  label: string;
  value: ReactNode;
  caption?: string | undefined;
  gold?: boolean;
}

export function StatTiles({ tiles }: { tiles: StatTile[] }) {
  const { colors } = useAppTheme();

  return (
    <TileGrid columns={tiles.length === 4 ? 2 : tiles.length}>
      {tiles.map((tile) => {
        const ink = tile.gold ? 'onGoldContainer' : 'onSurfaceVariant';
        return (
          <Card key={tile.key} style={[{ flex: 1 }, tile.gold && { backgroundColor: colors.goldContainer }]}>
            <View style={{ padding: spacing[3], gap: spacing[0.5] }}>
              <AppText variant="bodySmall" color={ink}>
                {tile.label}
              </AppText>
              {tile.value}
              {tile.caption ? (
                <AppText variant="bodySmall" color={ink} numberOfLines={1}>
                  {tile.caption}
                </AppText>
              ) : null}
            </View>
          </Card>
        );
      })}
    </TileGrid>
  );
}

export function StatValue(props: { children: ReactNode; suffix?: string | undefined; color?: ColorChoice }) {
  const { children, suffix } = props;
  return (
    <AppText variant="headlineSmall" color={props.color} numberOfLines={1} style={{ fontVariant: ['tabular-nums'] }}>
      {children}
      {suffix ? (
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {suffix}
        </AppText>
      ) : null}
    </AppText>
  );
}
