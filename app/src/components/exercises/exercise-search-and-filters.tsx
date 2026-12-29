import { AccordionItem } from '@/components/foundation/accordion-item';
import { Card, CardContent } from '@/components/foundation/card';
import { AppText } from '@/components/foundation/app-text';
import ExerciseMuscleSelector from '@/components/exercises/exercise-muscle-selector';
import { spacing } from '@/hooks/useAppTheme';
import { useTranslate } from '@tolgee/react';
import { translateExerciseMeta } from '@/utils/exercise-meta';
import { useState } from 'react';
import { View } from 'react-native';

import { SearchField } from '@/components/foundation/search-field';
import { ExpandChevron } from '@/components/foundation/expand-chevron';
import { SegmentListFormElement } from '@/components/foundation/segmented-list';

export default function ExerciseSearchAndFilters({
  searchText,
  setSearchText,
  muscleFilters,
  setMuscleFilters,
  autoFocus,
}: {
  autoFocus?: boolean;
  searchText: string;
  setSearchText: (text: string) => void;
  muscleFilters: string[];
  setMuscleFilters: (muscles: string[]) => void;
}) {
  const { t } = useTranslate();
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const selectedFiltersSubtitle =
    muscleFilters.map((m) => translateExerciseMeta(t, 'muscle', m)).join(', ') ||
    t('exercise.filters.none_applied.label');

  return (
    <View style={{ gap: spacing[2], paddingBottom: spacing[2] }}>
      <SearchField
        value={searchText}
        selectTextOnFocus
        autoFocus={autoFocus}
        onChangeText={setSearchText}
        autoCapitalize={'words'}
        autoCorrect={false}
        testID="exercise-search-input"
      />

      <Card>
        <SegmentListFormElement
          testID="expand-filters-btn"
          label={t('generic.filters.title')}
          line2={
            <AppText
              variant="bodySmall"
              color="onSurfaceVariant"
              numberOfLines={1}
              style={{ marginBlockStart: spacing[2] }}
            >
              {selectedFiltersSubtitle}
            </AppText>
          }
          right={<ExpandChevron isExpanded={filtersExpanded} />}
          isExpanded={filtersExpanded}
          onPress={() => setFiltersExpanded(!filtersExpanded)}
        />
        <AccordionItem isExpanded={filtersExpanded}>
          <CardContent>
            <ExerciseMuscleSelector muscles={muscleFilters} onChange={setMuscleFilters} />
          </CardContent>
        </AccordionItem>
      </Card>
    </View>
  );
}
