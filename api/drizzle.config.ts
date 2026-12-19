import { defineConfig } from 'drizzle-kit';

// Used by `drizzle-kit generate` only, which needs no connection: the
// migrations are applied by the db:migrate command (src/cli/db-migrate.ts).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
