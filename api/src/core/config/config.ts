import { z } from 'zod';

export type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace';

export const LLM_PROVIDER_NAMES = ['anthropic'] as const;
export type LlmProviderName = (typeof LLM_PROVIDER_NAMES)[number];

export type LlmConfig = Readonly<{
  provider: LlmProviderName;
  model: string;
  apiKey: string;
  maxOutputTokens: number;
}>;

export type Config = Readonly<{
  databaseUrl: string;
  apiPort: number;
  dataDir: string;
  logLevel: LogLevel;
  // EXT-R7: how long the replay extractor waits before answering, in
  // milliseconds, 0 to 600000.
  replayDelayMs: number;
  // EXTRACTOR: 'replay' by default; the model settings are null unless it is
  // 'llm' (LLM-R1, LLM-R2).
  extractor: 'replay' | 'llm';
  llm: LlmConfig | null;
  // AUTH-R1: the password every loaded user gets.
  seedDemoPassword: string;
  // AUTH-R4, AUTH-R7: the application's own origin, without a trailing slash.
  webOrigin: string;
}>;

// Names the bad variables and never their values: DATABASE_URL may hold a
// password (BASE-R15, rule 1 of CONTRIBUTING.md).
export class ConfigError extends Error {
  constructor(readonly variableNames: readonly string[]) {
    super(`Invalid configuration: ${variableNames.join(', ')}`);
    this.name = 'ConfigError';
  }
}

export const DEFAULT_SEED_DEMO_PASSWORD = 'demo-password';
export const DEFAULT_WEB_ORIGIN = 'http://localhost:5173';
const DEFAULT_API_PORT = 3000;
const DEFAULT_DATA_DIR = './data';
const DEFAULT_LOG_LEVEL = 'info';
const DEFAULT_REPLAY_DELAY_MS = 3000;
const MAX_REPLAY_DELAY_MS = 600_000;
const MAX_TCP_PORT = 65535;
const MAX_PASSWORD_LENGTH = 1024;
const DEFAULT_LLM_MAX_OUTPUT_TOKENS = 4000;
const MAX_LLM_MAX_OUTPUT_TOKENS = 128_000;
const MAX_LLM_MODEL_LENGTH = 200;
const MAX_LLM_API_KEY_LENGTH = 500;

// AUTH-R7: an http(s) origin; a path beyond '/', a query or a fragment is
// refused. Stored as the URL's origin, without a trailing slash.
function isWebOrigin(text: string): boolean {
  if (!URL.canParse(text)) {
    return false;
  }
  const { protocol, pathname, search, hash, username, password } = new URL(
    text,
  );
  const isHttp = protocol === 'http:' || protocol === 'https:';
  const isBare =
    pathname === '/' &&
    search === '' &&
    hash === '' &&
    username === '' &&
    password === '';
  return isHttp && isBare;
}

function isPostgresUrl(text: string): boolean {
  if (!URL.canParse(text)) {
    return false;
  }
  const { protocol } = new URL(text);
  return protocol === 'postgres:' || protocol === 'postgresql:';
}

const environmentSchema = z.object({
  DATABASE_URL: z.string().refine(isPostgresUrl),
  API_PORT: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(MAX_TCP_PORT))
    .default(DEFAULT_API_PORT),
  DATA_DIR: z.string().min(1).default(DEFAULT_DATA_DIR),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
    .default(DEFAULT_LOG_LEVEL),
  REPLAY_DELAY_MS: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(0).max(MAX_REPLAY_DELAY_MS))
    .default(DEFAULT_REPLAY_DELAY_MS),
  EXTRACTOR: z.enum(['replay', 'llm']).default('replay'),
  SEED_DEMO_PASSWORD: z
    .string()
    .min(1)
    .max(MAX_PASSWORD_LENGTH)
    .default(DEFAULT_SEED_DEMO_PASSWORD),
  WEB_ORIGIN: z
    .string()
    .refine(isWebOrigin)
    .transform((text) => new URL(text).origin)
    .default(DEFAULT_WEB_ORIGIN),
});

// Read only when EXTRACTOR=llm (LLM-R2).
const llmEnvironmentSchema = z.object({
  LLM_PROVIDER: z.enum(LLM_PROVIDER_NAMES),
  LLM_MODEL: z.string().min(1).max(MAX_LLM_MODEL_LENGTH),
  LLM_API_KEY: z.string().min(1).max(MAX_LLM_API_KEY_LENGTH),
  LLM_MAX_OUTPUT_TOKENS: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(MAX_LLM_MAX_OUTPUT_TOKENS))
    .default(DEFAULT_LLM_MAX_OUTPUT_TOKENS),
});

function badVariableNames(issues: z.ZodError['issues']): string[] {
  const names = issues.map((issue) => String(issue.path[0]));
  return [...new Set(names)];
}

export function parseConfig(
  env: Readonly<Record<string, string | undefined>>,
): Config {
  const parsed = environmentSchema.safeParse(env);
  const llmParsed =
    env['EXTRACTOR'] === 'llm' ? llmEnvironmentSchema.safeParse(env) : null;
  const issues = [
    ...(parsed.success ? [] : parsed.error.issues),
    ...(llmParsed === null || llmParsed.success ? [] : llmParsed.error.issues),
  ];
  // The Anthropic SDK reads this variable whatever the client options, and
  // merges it after the authentication header: it could replace the key or
  // add headers to the requests that carry transcripts (LLM-R2).
  const customHeaders =
    env['EXTRACTOR'] === 'llm' &&
    (env['ANTHROPIC_CUSTOM_HEADERS'] ?? '').trim() !== ''
      ? ['ANTHROPIC_CUSTOM_HEADERS']
      : [];
  if (
    !parsed.success ||
    (llmParsed !== null && !llmParsed.success) ||
    customHeaders.length > 0
  ) {
    throw new ConfigError([...badVariableNames(issues), ...customHeaders]);
  }
  return Object.freeze({
    databaseUrl: parsed.data.DATABASE_URL,
    apiPort: parsed.data.API_PORT,
    dataDir: parsed.data.DATA_DIR,
    logLevel: parsed.data.LOG_LEVEL,
    replayDelayMs: parsed.data.REPLAY_DELAY_MS,
    extractor: parsed.data.EXTRACTOR,
    llm:
      llmParsed === null
        ? null
        : Object.freeze({
            provider: llmParsed.data.LLM_PROVIDER,
            model: llmParsed.data.LLM_MODEL,
            apiKey: llmParsed.data.LLM_API_KEY,
            maxOutputTokens: llmParsed.data.LLM_MAX_OUTPUT_TOKENS,
          }),
    seedDemoPassword: parsed.data.SEED_DEMO_PASSWORD,
    webOrigin: parsed.data.WEB_ORIGIN,
  });
}

// The only read of process.env in the code base.
export function loadConfig(): Config {
  return parseConfig(process.env);
}
