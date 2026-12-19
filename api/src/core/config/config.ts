export type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace';

export type Config = Readonly<{
  databaseUrl: string;
  apiPort: number;
  dataDir: string;
  logLevel: LogLevel;
}>;

export class ConfigError extends Error {
  constructor(readonly variableNames: readonly string[]) {
    super(`Invalid configuration: ${variableNames.join(', ')}`);
    this.name = 'ConfigError';
  }
}

export function parseConfig(
  _env: Readonly<Record<string, string | undefined>>,
): Config {
  throw new Error('not implemented');
}

export function loadConfig(): Config {
  throw new Error('not implemented');
}
