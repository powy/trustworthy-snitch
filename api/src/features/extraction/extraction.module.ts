import { Logger, Module, type DynamicModule } from '@nestjs/common';
import type { Config } from '../../core/config/config.js';
import type { Database } from '../../core/database/database.js';
import { DATABASE } from '../../core/database/database.module.js';
import { ExtractionController } from './extraction.controller.js';
import { ExtractionJobs } from './extraction-jobs.js';
import { EXTRACTOR, type Extractor } from './extractor.js';
import { createLlmExtractor } from './llm/llm-extractor.js';
import { LLM_PROVIDER, type LlmProvider } from './llm/llm-provider.js';
import { createLlmProvider } from './llm/llm-providers.js';
import { createReplayExtractor } from './replay-extractor.js';

// The application replays recorded results (EXT-D2) unless EXTRACTOR=llm,
// which sends the transcripts to the configured model provider (LLM-R1).
@Module({})
export class ExtractionModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: ExtractionModule,
      controllers: [ExtractionController],
      providers: [
        {
          provide: LLM_PROVIDER,
          useFactory: () =>
            config.llm === null ? null : createLlmProvider(config.llm),
        },
        {
          provide: EXTRACTOR,
          inject: [DATABASE, LLM_PROVIDER],
          useFactory: (db: Database, provider: LlmProvider | null) => {
            if (config.extractor !== 'llm') {
              return createReplayExtractor(db, config.replayDelayMs);
            }
            // parseConfig makes this impossible: the model settings exist
            // whenever EXTRACTOR=llm.
            if (config.llm === null || provider === null) {
              throw new Error('EXTRACTOR=llm without model settings.');
            }
            return createLlmExtractor(provider, {
              model: config.llm.model,
              maxOutputTokens: config.llm.maxOutputTokens,
              logger: new Logger('LlmExtractor'),
            });
          },
        },
        {
          provide: ExtractionJobs,
          inject: [DATABASE, EXTRACTOR],
          useFactory: (db: Database, extractor: Extractor) =>
            new ExtractionJobs(config.databaseUrl, db, extractor),
        },
      ],
    };
  }
}
