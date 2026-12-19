import { Module, type DynamicModule } from '@nestjs/common';
import type { Config } from '../../core/config/config.js';
import type { Database } from '../../core/database/database.js';
import { DATABASE } from '../../core/database/database.module.js';
import { ExtractionController } from './extraction.controller.js';
import { ExtractionJobs } from './extraction-jobs.js';
import { EXTRACTOR, type Extractor } from './extractor.js';
import { createReplayExtractor } from './replay-extractor.js';

// The delivered application replays recorded results (EXT-D2): the LLM spec
// adds another extractor behind the same interface.
@Module({})
export class ExtractionModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: ExtractionModule,
      controllers: [ExtractionController],
      providers: [
        {
          provide: EXTRACTOR,
          inject: [DATABASE],
          useFactory: (db: Database) =>
            createReplayExtractor(db, config.replayDelayMs),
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
