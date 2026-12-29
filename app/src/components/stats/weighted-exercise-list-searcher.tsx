import { AppText } from '@/components/foundation/app-text';
import { Remote } from '@/components/foundation/remote';
import { SearchField } from '@/components/foundation/search-field';
import { PageList } from '@/components/layout/page-list';
import { WeightedExerciseStatSummary } from '@/components/stats/weighted-exercise-stat-summary';
import { spacing } from '@/hooks/useAppTheme';
import { GranularStatisticView, WeightedExerciseStatistics } from '@/store/stats';
import { RemoteData } from '@liftlog/models/remote';
import { T } from '@tolgee/react';
import { useState } from 'react';
import { View } from 'react-native';

export function WeightedExerciseListSearcher({
  stats,
  onItemPress,
}: {
  stats: RemoteData<GranularStatisticView>;
  onItemPress: (item: WeightedExerciseStatistics) => void;
}) {
  const [searchText, setSearchText] = useState('');
  const filteredExercises = stats
    .map((x) => x.weightedExerciseStats)
    .unwrapOr([])
    .filter((x) => x.exerciseName.toLocaleLowerCase().includes(searchText.toLocaleLowerCase()));

  return (
    <PageList
      narrow
      data={filteredExercises}
      keyExtractor={(item, index) => `${item.exerciseName}-${index}`}
      rows="segmented"
      header={
        <View style={{ paddingBottom: spacing[2] }}>
          <SearchField value={searchText} onChangeText={setSearchText} />
        </View>
      }
      empty={
        <Remote
          value={stats}
          success={() => (
            <AppText>
              <T keyName="stats.no_data.message" />
            </AppText>
          )}
        />
      }
      renderItem={({ item }) => <WeightedExerciseStatSummary onPress={onItemPress} exerciseStats={item} />}
    />
  );
}
