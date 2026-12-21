import { ConfigError, loadConfig, type Config } from '../core/config/config.js';
import { connectDatabase, type Database } from '../core/database/database.js';

export type CommandContext = Readonly<{ config: Config; db: Database }>;

// What the commands print about a failure: a name and a code, never a message
// that may hold a value of the data (rule 12 of AGENTS.md).
export function describeUnexpectedFailure(error: unknown): string {
  if (error instanceof Error) {
    const code = 'code' in error ? ` (${String(error.code)})` : '';
    return `${error.name}${code}`;
  }
  return 'unknown failure';
}

// Runs a command: loads the configuration, connects, prints the one line the
// command returns, and closes the connection. Errors listed in
// `reportedErrors` have a message made to be shown; any other error is reduced
// to its name and code.
export async function runCommand(
  command: (context: CommandContext) => Promise<string>,
  reportedErrors: readonly (new (...args: never[]) => Error)[] = [],
): Promise<void> {
  try {
    const config = loadConfig();
    const connection = connectDatabase(config.databaseUrl);
    try {
      const summary = await command({ config, db: connection.db });
      process.stdout.write(`${summary}\n`);
    } finally {
      await connection.close();
    }
  } catch (error) {
    const isReported =
      error instanceof ConfigError ||
      reportedErrors.some((errorClass) => error instanceof errorClass);
    const message =
      isReported && error instanceof Error
        ? error.message
        : `Command failed: ${describeUnexpectedFailure(error)}`;
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  }
}
