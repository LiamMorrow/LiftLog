import { LocalDate } from '@js-joda/core';
import { cell, parseCsvTable, parseOptionalNumber } from '@/services/csv-import/csv-parse-utils';
import { CsvImportOptions, NormalizedImportSession } from '@/services/csv-import/csv-to-sessions';
import { Weight, WeightUnit } from '@liftlog/models/weight';

export type JefitCsvRow = {
  date: string;
  session: string;
  bodyWeight: number | undefined;
  exercise: string;
  notes: string;
  sets: { reps: number; weight: number }[];
};

export type ParseJefitCsvResult =
  | { ok: true; rows: JefitCsvRow[]; weightUnit: WeightUnit | undefined }
  | { ok: false; error: string };

const REQUIRED_HEADERS = ['mydate', 'ename', 'logs'] as const;

/** JEFIT `SETTING.mass` cells are `" lbs"` or `" kg"`. */
function mapMassUnit(raw: string): WeightUnit | undefined {
  const u = raw.trim().toLowerCase();
  if (u === 'kg') {
    return 'kilograms';
  }
  if (u === 'lbs') {
    return 'pounds';
  }
  return undefined;
}

function parseLocalDate(raw: string): LocalDate | undefined {
  try {
    return LocalDate.parse(raw.trim());
  } catch {
    return undefined;
  }
}

function splitJefitSections(csvText: string): Map<string, string> {
  const text = csvText.replace(/^\uFEFF/, '');
  const sections = new Map<string, string>();
  const headerRegex = /^###\s+(.+?)\s+#+\s*$/gm;
  const matches = [...text.matchAll(headerRegex)];

  for (let i = 0; i < matches.length; i++) {
    const match = matches[i]!;
    const name = match[1]!.trim().toUpperCase();
    const start = (match.index ?? 0) + match[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1]!.index ?? text.length) : text.length;
    const body = text
      .slice(start, end)
      .replace(/^#+\s*$/gm, '')
      .trim();
    if (body) {
      sections.set(name, body);
    }
  }

  return sections;
}

/** Cardio/timed logs in JEFIT encode 5-tuples (`0x0.0,...`, or `0x0` padding with `record === 0`). */
function isCardioOrTimedLogs(rawLogs: string, record: number | undefined): boolean {
  const tokens = rawLogs
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) {
    return true;
  }
  if (tokens.some((t) => /^\d+(?:\.\d+)?x\d+\.\d+$/.test(t))) {
    return true;
  }
  return (record ?? 0) === 0 && tokens.includes('0x0');
}

function parseSetsFromLogs(rawLogs: string): { reps: number; weight: number }[] {
  const sets: { reps: number; weight: number }[] = [];
  for (const token of rawLogs.split(',')) {
    const match = token.trim().match(/^(\d+(?:\.\d+)?)x(\d+)$/);
    if (!match) {
      continue;
    }
    const weight = Number(match[1]);
    const reps = Number(match[2]);
    if (reps <= 0) {
      continue;
    }
    sets.push({ reps, weight });
  }
  return sets;
}

export function parseJefitCsv(csvText: string): ParseJefitCsvResult {
  const trimmed = csvText.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    return { ok: false, error: 'CSV is empty' };
  }

  const sections = splitJefitSections(trimmed);
  const exerciseLogsText = sections.get('EXERCISE LOGS');
  if (!exerciseLogsText) {
    return { ok: false, error: 'Missing JEFIT section: EXERCISE LOGS' };
  }

  const table = parseCsvTable(exerciseLogsText);
  if (!table.ok) {
    return table;
  }

  const missing = REQUIRED_HEADERS.filter((h) => !table.fields.some((f) => f.toLowerCase() === h.toLowerCase()));
  if (missing.length > 0) {
    return { ok: false, error: `Missing CSV columns: ${missing.join(', ')}` };
  }

  let weightUnit: WeightUnit | undefined;
  const settingSection = sections.get('SETTING');
  if (settingSection) {
    const settingTable = parseCsvTable(settingSection);
    if (settingTable.ok) {
      for (const row of settingTable.data) {
        const unit = mapMassUnit(cell(row, 'mass'));
        if (unit) {
          weightUnit = unit;
          break;
        }
      }
    }
  }

  const bodyWeightByDate = new Map<string, number>();
  const profileSection = sections.get('PROFILE');
  if (profileSection) {
    const profileTable = parseCsvTable(profileSection);
    if (profileTable.ok) {
      for (const row of profileTable.data) {
        const date = cell(row, 'mydate');
        const weight = parseOptionalNumber(cell(row, 'weight'));
        if (date && weight !== undefined && weight > 0) {
          bodyWeightByDate.set(date, weight);
        }
      }
    }
  }

  const notesByDateAndEid = new Map<string, string[]>();
  const notesSection = sections.get('NOTES');
  if (notesSection) {
    const notesTable = parseCsvTable(notesSection);
    if (notesTable.ok) {
      for (const row of notesTable.data) {
        const date = cell(row, 'mydate');
        const eid = cell(row, 'eid');
        const belongSys = cell(row, 'belongSys') || '0';
        const note = cell(row, 'mynote');
        if (date && eid && eid !== '0' && note) {
          const key = `${date}\0${belongSys}:${eid}`;
          const list = notesByDateAndEid.get(key) ?? [];
          list.push(note);
          notesByDateAndEid.set(key, list);
        }
      }
    }
  }

  const consumedNotes = new Set<string>();
  const rows: JefitCsvRow[] = [];

  for (const raw of table.data) {
    const date = cell(raw, 'mydate');
    const exercise = cell(raw, 'ename');
    const rawLogs = cell(raw, 'logs');
    if (!date || !exercise || !rawLogs) {
      continue;
    }

    if (isCardioOrTimedLogs(rawLogs, parseOptionalNumber(cell(raw, 'record')))) {
      continue;
    }

    const sets = parseSetsFromLogs(rawLogs);
    if (sets.length === 0) {
      continue;
    }

    const eid = cell(raw, 'eid');
    const belongSys = cell(raw, 'belongSys') || '0';
    const noteKey = `${date}\0${belongSys}:${eid}`;
    let notes = '';
    if (eid && !consumedNotes.has(noteKey)) {
      const matched = notesByDateAndEid.get(noteKey);
      if (matched && matched.length > 0) {
        notes = matched.join('\n');
        consumedNotes.add(noteKey);
      }
    }

    const belongSession = cell(raw, 'belongsession');
    rows.push({
      date,
      session: belongSession && belongSession !== '0' ? belongSession : '0',
      bodyWeight: bodyWeightByDate.get(date),
      exercise,
      notes,
      sets,
    });
  }

  if (rows.length === 0) {
    return { ok: false, error: 'No workout rows found in CSV' };
  }

  return { ok: true, rows, weightUnit };
}

export function jefitRowsToNormalized(
  rows: JefitCsvRow[],
  weightUnit: WeightUnit | undefined,
  options: CsvImportOptions = {},
): NormalizedImportSession[] {
  const unit = weightUnit ?? options.defaultWeightUnit ?? 'kilograms';
  const sessionName = options.sessionName ?? 'Imported from JEFIT';

  type Group = {
    dateKey: string;
    date: LocalDate;
    session: string;
    bodyWeight: number | undefined;
    exercises: JefitCsvRow[];
  };

  const groups = new Map<string, Group>();
  for (const row of rows) {
    const date = parseLocalDate(row.date);
    if (!date) {
      continue;
    }
    const dateKey = date.toString();
    const groupKey = `${dateKey}\0${row.session}`;
    let group = groups.get(groupKey);
    if (!group) {
      group = {
        dateKey,
        date,
        session: row.session,
        bodyWeight: row.bodyWeight,
        exercises: [],
      };
      groups.set(groupKey, group);
    }
    if (group.bodyWeight === undefined && row.bodyWeight !== undefined) {
      group.bodyWeight = row.bodyWeight;
    }
    group.exercises.push(row);
  }

  const sortedGroups = [...groups.values()].sort((a, b) => {
    if (a.dateKey !== b.dateKey) {
      return a.dateKey.localeCompare(b.dateKey);
    }
    return Number(a.session) - Number(b.session) || a.session.localeCompare(b.session);
  });

  const sessions: NormalizedImportSession[] = [];
  for (const group of sortedGroups) {
    const exerciseOrder: string[] = [];
    const byExercise = new Map<string, JefitCsvRow[]>();
    for (const row of group.exercises) {
      if (!byExercise.has(row.exercise)) {
        exerciseOrder.push(row.exercise);
        byExercise.set(row.exercise, []);
      }
      byExercise.get(row.exercise)!.push(row);
    }

    const exercises = exerciseOrder.flatMap((exerciseName) => {
      const exerciseRows = byExercise.get(exerciseName)!;
      const allSets = exerciseRows.flatMap((r) => r.sets);
      if (allSets.length === 0) {
        return [];
      }
      const noteParts = exerciseRows.map((r) => r.notes.trim()).filter(Boolean);
      const notes = noteParts.length > 0 ? noteParts.join('\n') : undefined;
      return [
        {
          name: exerciseName,
          notes,
          sets: allSets.map((set) => ({ reps: set.reps, weight: set.weight, unit })),
        },
      ];
    });

    if (exercises.length === 0) {
      continue;
    }

    sessions.push({
      contentDateKey: `jefit|${group.dateKey}|s${group.session}`,
      date: group.date,
      sessionName,
      bodyweight: group.bodyWeight !== undefined ? new Weight(group.bodyWeight, unit) : undefined,
      exercises,
    });
  }

  return sessions;
}
