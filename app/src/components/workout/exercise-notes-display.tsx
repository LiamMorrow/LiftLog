import { AppText } from '@/components/foundation/app-text';
import { NativeIcon } from '@/components/foundation/native-icon';
import { iconSizes, spacing, useAppTheme } from '@/hooks/useAppTheme';
import { useAppSelector } from '@/store';
import NotesIcon from '@expo/material-symbols/sticky_note_2.xml';
import { RecordedExercise } from '@liftlog/models/session-models';
import { useTranslate } from '@tolgee/react';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

interface ExerciseNotesDisplayProps {
  exercise: RecordedExercise;
  previousExercise: RecordedExercise | undefined;
}

export default function ExerciseNotesDisplay({ exercise, previousExercise }: ExerciseNotesDisplayProps) {
  const { t } = useTranslate();
  const { colors } = useAppTheme();
  const expandByDefault = useAppSelector((x) => x.settings.notesExpandedByDefault);
  const showPlanNotes = useAppSelector((x) => x.settings.showPlanNotesInWorkout);
  const [expanded, setExpanded] = useState(expandByDefault);

  const notes = [
    { testID: 'exercise-notes', text: exercise.notes, color: 'onSurface' as const },
    {
      testID: 'exercise-blueprint-notes',
      text: showPlanNotes ? exercise.blueprint.notes : undefined,
      color: 'onSurfaceVariant' as const,
    },
    {
      testID: 'exercise-previous-notes',
      text: previousExercise?.notes ? t('workout.previous_notes.label', { notes: previousExercise.notes }) : undefined,
      color: 'onSurfaceVariant' as const,
    },
  ].filter((note) => note.text);

  if (!notes.length) {
    return undefined;
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      hitSlop={{ bottom: spacing[4] }}
      onPress={() => setExpanded(!expanded)}
      style={{ flexDirection: 'row', gap: spacing[2], paddingTop: spacing[3] }}
    >
      <View style={{ paddingTop: spacing[0.5] }}>
        <NativeIcon
          icon={NotesIcon}
          systemImage="text.alignleft"
          size={iconSizes.xSmall}
          color={colors.onSurfaceVariant}
        />
      </View>
      <View style={{ flex: 1, gap: spacing[1] }}>
        {(expanded ? notes : notes.slice(0, 1)).map((note) => (
          <AppText
            key={note.testID}
            testID={note.testID}
            variant="bodyMedium"
            color={note.color}
            numberOfLines={expanded ? undefined : 1}
          >
            {note.text}
          </AppText>
        ))}
      </View>
    </Pressable>
  );
}
