import { applyMigrations } from '../core/database/migrations.js';
import { runCommand } from './run-command.js';

await runCommand(async ({ db }) => {
  await applyMigrations(db);
  return 'Migrations applied.';
});
