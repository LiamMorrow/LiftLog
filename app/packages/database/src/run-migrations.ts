import { eq } from 'drizzle-orm';
import { JsMigration } from './js-migrations';
import { Database } from './database';
import { dataMigrationsSchema } from './schema';

export interface MigrationBundle {
  journal: { entries: { idx: number; when: number; tag: string; breakpoints: boolean }[] };
  migrations: Record<string, string>;
}

/** The parts of a migration that depend on the SQLite driver. */
export interface MigrationDriver {
  migrate(bundle: MigrationBundle): Promise<void>;
  /** Returns a new drizzle instance for the same connection. */
  createInstance(): Database;
}

export async function runMigrations(
  db: Database,
  driver: MigrationDriver,
  bundle: MigrationBundle,
  jsSteps: JsMigration[],
) {
  const tags = bundle.journal.entries.map((entry) => entry.tag);
  const pinned = jsSteps.map((step) => {
    const index = tags.indexOf(step.after);
    if (index === -1) {
      throw new Error(`JS migration ${step.id} is pinned to unknown SQL migration ${step.after}`);
    }
    return { step, index };
  });

  for (const { step, index } of [...pinned].sort((a, b) => a.index - b.index)) {
    await driver.migrate({
      ...bundle,
      journal: { ...bundle.journal, entries: bundle.journal.entries.slice(0, index + 1) },
    });
    if (db.select().from(dataMigrationsSchema).where(eq(dataMigrationsSchema.id, step.id)).get()) {
      continue;
    }
    // A step declares tables as they were when it was written, and drizzle caches column names per table
    // name on each instance. Its own instance keeps those stale copies from shadowing the current schema.
    driver.createInstance().transaction((tx) => {
      step.run(tx);
      tx.insert(dataMigrationsSchema).values({ id: step.id }).run();
    });
  }
  await driver.migrate(bundle);
}
