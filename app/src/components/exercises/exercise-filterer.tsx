import ExerciseSearchAndFilters from '@/components/exercises/exercise-search-and-filters';
import { rankExercises } from '@/components/exercises/rank-exercises';
import { useAppSelector } from '@/store';
import { selectExercises } from '@/store/stored-sessions';
import { useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';

export default function ExerciseFilterer(props: { onFilteredExerciseIdsChange: (ids: string[]) => void }) {
  const exercises = useAppSelector(selectExercises);
  const [muscleFilters, setMuscleFilters] = useState([] as string[]);
  const [searchText, setSearchText] = useState('');

  const search = useDebouncedCallback(() => {
    props.onFilteredExerciseIdsChange(rankExercises(exercises, { searchText, muscles: muscleFilters }));
  }, 100);

  return (
    <ExerciseSearchAndFilters
      searchText={searchText}
      setSearchText={(s) => {
        setSearchText(s);
        search();
      }}
      muscleFilters={muscleFilters}
      setMuscleFilters={(m) => {
        setMuscleFilters(m);
        search();
      }}
    />
  );
}
