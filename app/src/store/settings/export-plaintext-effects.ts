import { RecordedCardioExercise, RecordedExercise, Session } from '@liftlog/models/session-models';
import { AddEffectFn } from '@/store/store';
import { exportPlainText } from '@/store/settings';
import Enumerable from 'linq';
import { match } from 'ts-pattern';
import BigNumber from 'bignumber.js';
import { jsonToCSV } from 'react-native-csv';
import { shortFormatWeightUnit } from '@liftlog/models/weight';
import { DateTimeFormatter, LocalDateTime } from '@js-joda/core';
import { readSessions } from '@liftlog/database/sessions';
import { TemporalComparer } from '@liftlog/models/comparers';
import { getSessionReferenceTime } from '@/store/stored-sessions';

export function addExportPlaintextEffects(addEffect: AddEffectFn) {
  addEffect(exportPlainText, async ({ payload: { format } }, { extra: { db, fileExportService } }) => {
    const sessions = Enumerable.from(readSessions(db).sessions).orderByDescending(
      (x) => getSessionReferenceTime(x),
      TemporalComparer,
    );
    const now = LocalDateTime.now()
      .withNano(0)
      .format(DateTimeFormatter.ISO_LOCAL_DATE_TIME)
      .replaceAll(':', '')
      .replaceAll('T', '_')
      .replaceAll('-', '');
    const [fileName, bytes, contentType] = await match(format)
      .with('CSV', async () => [`liftlog-export.${now}.csv`, await exportToCsv(sessions), 'text/csv'] as const)
      .with(
        'JSON',
        async () => [`liftlog-export.${now}.json`, await exportToJson(sessions), 'application/json'] as const,
      )
      .exhaustive();

    await fileExportService.exportBytes(fileName, bytes, contentType);
  });
}

async function exportToJson(sessions: Enumerable.IEnumerable<Session>): Promise<Uint8Array> {
  const exportedSets = sessions
    .select((x) => ({
      // oxlint-disable-next-line typescript/no-misused-spread
      ...x,
      // oxlint-disable-next-line typescript/no-misused-spread
      blueprint: { ...x.blueprint, exercises: undefined },
    }))
    .toArray();
  return new TextEncoder().encode(JSON.stringify(exportedSets));
}

async function exportToCsv(sessions: Enumerable.IEnumerable<Session>): Promise<Uint8Array> {
  const exportedSets = sessions
    .selectMany((session) => session.recordedExercises.map((exercise) => ({ session, exercise })))
    .selectMany(({ session, exercise }) => ExportedSetCsvRow.fromModel(session, exercise));
  const csvString = jsonToCSV(exportedSets.toArray());
  return new TextEncoder().encode(csvString);
}

class ExportedSetCsvRow {
  constructor(
    public SessionId: string,
    public Timestamp: string,
    public Exercise: string,
    public Weight: BigNumber | '',
    public WeightUnit: string,
    public Reps: number,
    public TargetReps: number,
    public Notes: string,
  ) {}
  static fromModel(session: Session, exercise: RecordedExercise): ExportedSetCsvRow[] {
    // TODO: What do we do about cardio?
    if (exercise instanceof RecordedCardioExercise) {
      return [];
    }
    return exercise.potentialSets
      .map((set, index) => ({ set, index }))
      .filter((x) => x.set.set)
      .map(
        ({ set, index }) =>
          new ExportedSetCsvRow(
            session.id,
            set.set!.completionDateTime.toString(),
            exercise.blueprint.name,
            // An exercise with no load has no weight to report.
            exercise.tracksResistance ? set.weight.value : '',
            exercise.tracksResistance ? shortFormatWeightUnit(set.weight.unit) : '',
            set.set!.repsCompleted,
            exercise.repsTargetForSet(index).max,
            exercise.notes ?? '',
          ),
      );
  }
}
