import { type JsMigration, jsMigrations } from '@liftlog/database/js-migrations';
import migrations from '@liftlog/database/drizzle/migrations';
import { type MigrationBundle, runMigrations } from '@liftlog/database/run-migrations';
import { DatabaseImporter } from '@/services/database-import-service';
import { Logger } from '@/services/logger';
import { sql } from 'drizzle-orm';
import { drizzle, ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import type { SQLiteDatabase } from 'expo-sqlite';

/** Every instance `drizzle()` returns carries its client; the exported type just does not say so. */
function clientOf(db: ExpoSQLiteDatabase): SQLiteDatabase {
  return (db as ExpoSQLiteDatabase & { $client: SQLiteDatabase }).$client;
}

export async function migrateDatabase(db: ExpoSQLiteDatabase, bundle: MigrationBundle, jsSteps: JsMigration[]) {
  const driver = {
    migrate: (bundleToRun: MigrationBundle) => migrate(db, bundleToRun),
    createInstance: () => drizzle(clientOf(db)),
  };
  await runMigrations(db, driver, bundle, jsSteps);
}

export class DatabaseMigrationService {
  // DO NOT Add a dependency to getState here, it gets messy quick
  constructor(
    private readonly db: ExpoSQLiteDatabase,
    private readonly logger: Logger,
    private readonly importService: DatabaseImporter,
  ) {}

  async migrate(): Promise<void> {
    const now = performance.now();
    await migrateDatabase(this.db, migrations, jsMigrations);

    await this.importService.importOldData();
    this.db.run(sql`PRAGMA foreign_keys = ON`);

    this.logger.info('Migrated DB in ' + (performance.now() - now) + 'ms');
  }
}
