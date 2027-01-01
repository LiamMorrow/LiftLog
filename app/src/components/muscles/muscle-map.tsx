import {
  muscleMapBack,
  muscleMapFigureHeight,
  muscleMapFigureWidth,
  muscleMapFront,
  MuscleMapRegion,
} from '@/components/muscles/muscle-map-paths';
import { useAppTheme } from '@/hooks/useAppTheme';
import { toKeySegment } from '@/utils/exercise-meta';
import { StyleProp, View, ViewStyle } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

const figureGap = 30;
const width = muscleMapFigureWidth * 2 + figureGap;
/** Keeps a barely trained muscle distinguishable from an untrained one. */
const minTrainedOpacity = 0.3;

export function MuscleMap(props: { intensities: Partial<Record<string, number>>; style?: StyleProp<ViewStyle> }) {
  const intensities = new Map(
    Object.entries(props.intensities).map(([muscle, intensity]) => [
      toKeySegment(muscle),
      Math.min(Math.max(intensity ?? 0, 0), 1),
    ]),
  );

  return (
    <View style={[{ width: '100%', aspectRatio: width / muscleMapFigureHeight }, props.style]}>
      <Svg viewBox={`0 0 ${width} ${muscleMapFigureHeight}`} width="100%" height="100%">
        <Figure regions={muscleMapFront} intensities={intensities} />
        <G transform={`translate(${muscleMapFigureWidth + figureGap}, 0)`}>
          <Figure regions={muscleMapBack} intensities={intensities} />
        </G>
      </Svg>
    </View>
  );
}

function Figure({ regions, intensities }: { regions: MuscleMapRegion[]; intensities: Map<string, number> }) {
  return (
    <>
      {regions.map((region, index) => (
        <G key={index}>
          <Region region={region} intensity={region.muscle ? (intensities.get(region.muscle) ?? 0) : 0} />
          {region.mirror && (
            <G transform={`translate(${muscleMapFigureWidth}, 0) scale(-1, 1)`}>
              <Region region={region} intensity={region.muscle ? (intensities.get(region.muscle) ?? 0) : 0} />
            </G>
          )}
        </G>
      ))}
    </>
  );
}

function Region({ region: { tone, d }, intensity }: { region: MuscleMapRegion; intensity: number }) {
  const { colors } = useAppTheme();
  if (tone === 'line') {
    return <Path d={d} fill="none" stroke={colors.pageBackground} strokeWidth={1.3} />;
  }
  if (tone === 'muscle') {
    const outline = { stroke: colors.pageBackground, strokeWidth: 3.2, strokeLinejoin: 'round' } as const;
    return (
      <>
        <Path d={d} fill={colors.surfaceContainerHighest} {...outline} />
        {intensity > 0 && (
          <Path
            d={d}
            fill={colors.primary}
            fillOpacity={minTrainedOpacity + (1 - minTrainedOpacity) * intensity}
            {...outline}
          />
        )}
      </>
    );
  }
  const fills = {
    body: colors.outlineVariant,
    gap: colors.pageBackground,
    hair: colors.scheme === 'dark' ? colors.surfaceContainerHighest : colors.outline,
  };
  return <Path d={d} fill={fills[tone]} />;
}
