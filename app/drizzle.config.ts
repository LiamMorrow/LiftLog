import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './packages/database/src/schema.ts',
  out: './packages/database/src/drizzle',
  dialect: 'sqlite',
  driver: 'expo',
});
