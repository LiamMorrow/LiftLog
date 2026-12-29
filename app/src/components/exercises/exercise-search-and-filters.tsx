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
import { NativeIconButton } from '@/components/foundation/native-icon-button';
import KeyboardArrowUpIcon from '@expo/material-symbols/keyboard_arrow_up.xml';
import KeyboardArrowDownIcon from '@expo/material-symbols/keyboard_arrow_down.xml';

const EXAMPLE_SEARCHES = ['ohp', 'db curl', 'bb squat', 'press incline'];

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
  // Android selects the text on the layout that follows focus, which an empty field only gets once typed in
  const [startsFilled] = useState(!!searchText);
  const [example] = useState(() => EXAMPLE_SEARCHES[Math.floor(Math.random() * EXAMPLE_SEARCHES.length)]!);
  const selectedFiltersSubtitle =
    muscleFilters.map((m) => translateExerciseMeta(t, 'muscle', m)).join(', ') ||
    t('exercise.filters.none_applied.label');

  return (
    <View style={{ gap: spacing[2], paddingBottom: spacing[2] }}>
      <SearchField
        value={searchText}
        placeholder={t('exercise.search.placeholder', { example })}
        selectTextOnFocus={startsFilled}
        autoFocus={autoFocus}
        onChangeText={setSearchText}
        autoCapitalize={'words'}
        autoCorrect={false}
        testID="exercise-search-input"
      />

      <Card>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            minHeight: 72,
            paddingInlineStart: spacing[4],
            paddingInlineEnd: spacing[2],
          }}
        >
          <View style={{ flex: 1, paddingInlineEnd: spacing[4] }}>
            <AppText variant="bodyLarge" numberOfLines={1}>
              {t('generic.filters.title')}
            </AppText>
            <AppText variant="bodyMedium" numberOfLines={1}>
              {selectedFiltersSubtitle}
            </AppText>
          </View>
          <NativeIconButton
            icon={filtersExpanded ? KeyboardArrowUpIcon : KeyboardArrowDownIcon}
            systemImage={filtersExpanded ? 'chevron.up' : 'chevron.down'}
            testID="expand-filters-btn"
            variant="tonal"
            label={t(filtersExpanded ? 'generic.collapse.button' : 'generic.expand.button')}
            onPress={() => setFiltersExpanded(!filtersExpanded)}
          />
        </View>
        <AccordionItem isExpanded={filtersExpanded}>
          <CardContent>
            <ExerciseMuscleSelector muscles={muscleFilters} onChange={setMuscleFilters} />
          </CardContent>
        </AccordionItem>
      </Card>
    </View>
  );
}
