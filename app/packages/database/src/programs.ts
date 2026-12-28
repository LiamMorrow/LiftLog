import { programsSchema } from './schema';
import { ProgramBlueprint } from '@liftlog/models/blueprint-models';
import { programBlueprintMigrations } from '@liftlog/models/storage/versions/migrations';
import { eq } from 'drizzle-orm';
import { Database } from './database';

export function readPrograms(db: Database): Record<string, ProgramBlueprint> {
  const rows = db.select().from(programsSchema).all();
  return Object.fromEntries(rows.map((row) => [row.id, toProgram(row)]));
}

export function readProgram(db: Database, id: string): ProgramBlueprint | undefined {
  const row = db.select().from(programsSchema).where(eq(programsSchema.id, id)).get();
  return row && toProgram(row);
}

export function readActiveProgramId(db: Database): string | undefined {
  return db.select({ id: programsSchema.id }).from(programsSchema).where(eq(programsSchema.active, true)).get()?.id;
}

/** A new program is stored inactive, and an existing program keeps its flag. */
export function writeProgram(db: Database, id: string, program: ProgramBlueprint) {
  const payload = program.toJSON();
  db.insert(programsSchema)
    .values({ id, active: false, payload })
    .onConflictDoUpdate({ target: programsSchema.id, set: { payload } })
    .run();
}

export function setActiveProgram(tx: Database, id: string) {
  tx.update(programsSchema).set({ active: false }).where(eq(programsSchema.active, true)).run();
  tx.update(programsSchema).set({ active: true }).where(eq(programsSchema.id, id)).run();
}

function toProgram({ payload }: typeof programsSchema.$inferSelect): ProgramBlueprint {
  return ProgramBlueprint.fromJSON(programBlueprintMigrations.migrate(payload));
}
