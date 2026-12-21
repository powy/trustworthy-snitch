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
      extractor: 'replay',
      llm: null,
      seedDemoPassword: 'demo-password',
      webOrigin: 'http://localhost:5173',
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
      extractor: 'replay',
      llm: null,
      seedDemoPassword: 'demo-password',
      webOrigin: 'http://localhost:5173',
    });
  });

  it('AUTH-R1: parseConfig reads SEED_DEMO_PASSWORD, with demo-password as the default', () => {
    expect(parseConfig({ DATABASE_URL: validUrl }).seedDemoPassword).toBe(
      'demo-password',
    );
    expect(
      parseConfig({
        DATABASE_URL: validUrl,
        SEED_DEMO_PASSWORD: 'another-pass',
      }).seedDemoPassword,
    ).toBe('another-pass');

    const tooLong = 'x'.repeat(1025);
    for (const refused of ['', tooLong]) {
      const error = configErrorOf({
        DATABASE_URL: validUrl,
        SEED_DEMO_PASSWORD: refused,
      });

      expect(error.variableNames).toEqual(['SEED_DEMO_PASSWORD']);
    }
    expect(
      configErrorOf({ DATABASE_URL: validUrl, SEED_DEMO_PASSWORD: tooLong })
        .message,
    ).not.toContain(tooLong);
  });

  it('AUTH-R7: config reads WEB_ORIGIN as an origin, default http://localhost:5173', () => {
    expect(parseConfig({ DATABASE_URL: validUrl }).webOrigin).toBe(
      'http://localhost:5173',
    );
    expect(
      parseConfig({
        DATABASE_URL: validUrl,
        WEB_ORIGIN: 'https://snitch.example',
      }).webOrigin,
    ).toBe('https://snitch.example');
    expect(
      parseConfig({
        DATABASE_URL: validUrl,
        WEB_ORIGIN: 'https://snitch.example/',
      }).webOrigin,
    ).toBe('https://snitch.example');

    for (const refused of [
      'http://localhost:5173/app',
      'https://snitch.example?x=1',
      'ftp://snitch.example',
      'not a url',
    ]) {
      const error = configErrorOf({
        DATABASE_URL: validUrl,
        WEB_ORIGIN: refused,
      });

      expect(error.variableNames, refused).toContain('WEB_ORIGIN');
      expect(error.message, refused).not.toContain(refused);
    }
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

describe('parseConfig: the extractor and the model', () => {
  const llmEnv = {
    DATABASE_URL: validUrl,
    EXTRACTOR: 'llm',
    LLM_PROVIDER: 'anthropic',
    LLM_MODEL: 'test-model',
    LLM_API_KEY: 'test-key-not-a-real-key',
  };

  it('LLM-R1: without EXTRACTOR the extractor is replay and llm is null, whatever LLM_* holds', () => {
    const plain = parseConfig({ DATABASE_URL: validUrl });
    const withModelVariables = parseConfig({
      DATABASE_URL: validUrl,
      LLM_PROVIDER: 'not-a-provider',
      LLM_MODEL: '',
      LLM_API_KEY: '',
      LLM_MAX_OUTPUT_TOKENS: 'abc',
    });
    const replay = parseConfig({ DATABASE_URL: validUrl, EXTRACTOR: 'replay' });

    for (const config of [plain, withModelVariables, replay]) {
      expect(config.extractor).toBe('replay');
      expect(config.llm).toBeNull();
    }
  });

  it('LLM-R1: EXTRACTOR=llm with the three variables gives the llm config', () => {
    const config = parseConfig(llmEnv);
    const customized = parseConfig({
      ...llmEnv,
      LLM_MAX_OUTPUT_TOKENS: '1500',
    });

    expect(config.extractor).toBe('llm');
    expect(config.llm).toEqual({
      provider: 'anthropic',
      model: 'test-model',
      apiKey: 'test-key-not-a-real-key',
      maxOutputTokens: 4000,
    });
    expect(customized.llm?.maxOutputTokens).toBe(1500);
    expect(
      parseConfig({ ...llmEnv, LLM_MAX_OUTPUT_TOKENS: '128000' }).llm
        ?.maxOutputTokens,
    ).toBe(128000);
    expect(Object.isFrozen(config)).toBe(true);
  });

  it.each(['LLM_PROVIDER', 'LLM_MODEL', 'LLM_API_KEY'])(
    'LLM-R2: EXTRACTOR=llm refuses %s absent or empty and names it',
    (variable) => {
      const withoutVariable = { ...llmEnv, [variable]: undefined };
      const withEmptyVariable = { ...llmEnv, [variable]: '' };

      for (const env of [withoutVariable, withEmptyVariable]) {
        const error = configErrorOf(env);
        expect(error.variableNames).toEqual([variable]);
        expect(error.message).toContain(variable);
      }
    },
  );

  it('LLM-R2: EXTRACTOR=llm with none of the three variables names all three', () => {
    const error = configErrorOf({ DATABASE_URL: validUrl, EXTRACTOR: 'llm' });

    expect(error.variableNames).toEqual(
      expect.arrayContaining(['LLM_PROVIDER', 'LLM_MODEL', 'LLM_API_KEY']),
    );
    expect(error.variableNames).toHaveLength(3);
  });

  it.each([
    ['EXTRACTOR', 'an unknown extractor', 'gpt'],
    ['EXTRACTOR', 'an empty value', ''],
    ['LLM_PROVIDER', 'an unknown provider', 'other'],
    ['LLM_MODEL', '201 characters', 'm'.repeat(201)],
    ['LLM_API_KEY', '501 characters', 'k'.repeat(501)],
    ['LLM_MAX_OUTPUT_TOKENS', 'zero', '0'],
    ['LLM_MAX_OUTPUT_TOKENS', 'negative', '-1'],
    ['LLM_MAX_OUTPUT_TOKENS', 'letters', 'abc'],
    ['LLM_MAX_OUTPUT_TOKENS', 'a decimal', '1.5'],
    ['LLM_MAX_OUTPUT_TOKENS', 'above 128000', '128001'],
  ])(
    'LLM-R2: bad value of %s is refused by name (%s)',
    (variable, _label, badValue) => {
      const error = configErrorOf({ ...llmEnv, [variable]: badValue });

      expect(error.variableNames).toEqual([variable]);
      expect(error.message).toContain(variable);
    },
  );

  it('LLM-R10: the configuration error never contains the API key', () => {
    const markedKey = 'sk-test-marker-7f3a9c-not-a-real-key';
    const error = configErrorOf({
      ...llmEnv,
      LLM_API_KEY: markedKey,
      LLM_MODEL: undefined,
    });

    expect(error.variableNames).toEqual(['LLM_MODEL']);
    expect(error.message).not.toContain(markedKey);
    expect(JSON.stringify(error)).not.toContain(markedKey);
  });

  it('LLM-R2: EXTRACTOR=llm refuses ANTHROPIC_CUSTOM_HEADERS, naming it and never its value', () => {
    const markedValue = 'x-marker-9d41: header-value-not-real';
    const alone = configErrorOf({
      ...llmEnv,
      ANTHROPIC_CUSTOM_HEADERS: markedValue,
    });
    const withOtherBadVariable = configErrorOf({
      ...llmEnv,
      LLM_MODEL: undefined,
      ANTHROPIC_CUSTOM_HEADERS: markedValue,
    });

    expect(alone.variableNames).toEqual(['ANTHROPIC_CUSTOM_HEADERS']);
    expect(alone.message).toContain('ANTHROPIC_CUSTOM_HEADERS');
    expect(alone.message).not.toContain(markedValue);
    expect(withOtherBadVariable.variableNames).toEqual(
      expect.arrayContaining(['LLM_MODEL', 'ANTHROPIC_CUSTOM_HEADERS']),
    );
    expect(withOtherBadVariable.message).not.toContain(markedValue);
  });

  it('LLM-R2: EXTRACTOR=llm accepts a blank ANTHROPIC_CUSTOM_HEADERS', () => {
    for (const blank of ['', '   ']) {
      const config = parseConfig({
        ...llmEnv,
        ANTHROPIC_CUSTOM_HEADERS: blank,
      });

      expect(config.extractor).toBe('llm');
    }
  });

  it('LLM-R1: ANTHROPIC_CUSTOM_HEADERS is ignored with the replay extractor', () => {
    const headers = 'x-marker-9d41: header-value-not-real';

    for (const extractorEnv of [{}, { EXTRACTOR: 'replay' }]) {
      const config = parseConfig({
        DATABASE_URL: validUrl,
        ...extractorEnv,
        ANTHROPIC_CUSTOM_HEADERS: headers,
      });

      expect(config.extractor).toBe('replay');
      expect(config.llm).toBeNull();
    }
  });
});
