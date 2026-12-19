import { ConfigError, parseConfig } from './config.js';

const validUrl = 'postgres://snitch:snitch@localhost:5432/snitch_test';

function configErrorOf(env: Record<string, string | undefined>): ConfigError {
  try {
    parseConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) {
      return error;
    }
    throw error;
  }
  throw new Error('parseConfig did not throw');
}

describe('parseConfig', () => {
  it('BASE-R15: parseConfig applies the defaults and returns a frozen config', () => {
    const config = parseConfig({ DATABASE_URL: validUrl });

    expect(config).toEqual({
      databaseUrl: validUrl,
      apiPort: 3000,
      dataDir: './data',
      logLevel: 'info',
      replayDelayMs: 3000,
    });
    expect(Object.isFrozen(config)).toBe(true);
  });

  it('BASE-R15: parseConfig reads every variable', () => {
    const config = parseConfig({
      DATABASE_URL: 'postgresql://user:pw@db.example.test:5433/other',
      API_PORT: '4100',
      DATA_DIR: '/var/snitch-data',
      LOG_LEVEL: 'debug',
    });

    expect(config).toEqual({
      databaseUrl: 'postgresql://user:pw@db.example.test:5433/other',
      apiPort: 4100,
      dataDir: '/var/snitch-data',
      logLevel: 'debug',
      replayDelayMs: 3000,
    });
  });

  it('BASE-R15: parseConfig names a missing DATABASE_URL', () => {
    const error = configErrorOf({});

    expect(error.variableNames).toEqual(['DATABASE_URL']);
    expect(error.message).toContain('DATABASE_URL');
  });

  it.each([
    ['DATABASE_URL', 'not a url'],
    ['DATABASE_URL', 'http://x'],
    ['API_PORT', 'abc'],
    ['API_PORT', '0'],
    ['API_PORT', '70000'],
    ['API_PORT', '3.5'],
    ['LOG_LEVEL', 'loud'],
  ])(
    'BASE-R15: parseConfig names each malformed variable without its value (%s=%s)',
    (variable, badValue) => {
      const error = configErrorOf({
        DATABASE_URL: validUrl,
        [variable]: badValue,
      });

      expect(error.variableNames).toEqual([variable]);
      expect(error.message).toContain(variable);
      expect(error.message).not.toContain(badValue);
    },
  );

  it('BASE-R15: parseConfig names each malformed variable without its value (password)', () => {
    const error = configErrorOf({
      DATABASE_URL: 'mysql://snitch:hunter2-vq93@localhost/snitch',
    });

    expect(error.variableNames).toEqual(['DATABASE_URL']);
    expect(error.message).not.toContain('hunter2-vq93');
  });

  it('EXT-R7: parseConfig reads REPLAY_DELAY_MS as a number of milliseconds, 3000 by default', () => {
    expect(parseConfig({ DATABASE_URL: validUrl }).replayDelayMs).toBe(3000);
    expect(
      parseConfig({ DATABASE_URL: validUrl, REPLAY_DELAY_MS: '0' })
        .replayDelayMs,
    ).toBe(0);
    expect(
      parseConfig({ DATABASE_URL: validUrl, REPLAY_DELAY_MS: '1500' })
        .replayDelayMs,
    ).toBe(1500);
    expect(
      parseConfig({ DATABASE_URL: validUrl, REPLAY_DELAY_MS: '600000' })
        .replayDelayMs,
    ).toBe(600000);
  });

  it.each(['-1', 'abc', '600001', '1.5', ''])(
    'EXT-R7: parseConfig refuses REPLAY_DELAY_MS=%j and names the variable only',
    (badValue) => {
      const error = configErrorOf({
        DATABASE_URL: validUrl,
        REPLAY_DELAY_MS: badValue,
      });

      expect(error.variableNames).toEqual(['REPLAY_DELAY_MS']);
      expect(error.message).toContain('REPLAY_DELAY_MS');
    },
  );

  it('BASE-R15: parseConfig names every bad variable at once', () => {
    const error = configErrorOf({ API_PORT: 'abc' });

    expect(error.variableNames).toEqual(
      expect.arrayContaining(['DATABASE_URL', 'API_PORT']),
    );
    expect(error.message).toContain('DATABASE_URL');
    expect(error.message).toContain('API_PORT');
  });
});
