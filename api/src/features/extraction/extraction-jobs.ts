import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { PgBoss } from 'pg-boss';
import { z } from 'zod';
import type { Database } from '../../core/database/database.js';
import type { Extractor } from './extractor.js';
import {
  isMissingTableError,
  markRunningRunsFailed,
} from './extraction.repository.js';
import { runExtraction } from './run-extraction.js';

const EXTRACTION_QUEUE = 'extraction-runs';
// The integration tests start many applications at once.
const JOB_QUEUE_MAX_CONNECTIONS = 3;
const POLLING_INTERVAL_SECONDS = 0.5;
const CONCURRENT_RUNS = 4;

const jobDataSchema = z.object({ runId: z.uuid() });

// EXT-D7: the job engine pg-boss runs inside the API process and keeps its
// own tables in its own schema. No automatic retry: a failed run is retried
// by a user (EXT-R4).
@Injectable()
export class ExtractionJobs implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ExtractionJobs.name);
  private readonly boss: PgBoss;

  constructor(
    databaseUrl: string,
    private readonly db: Database,
    private readonly extractor: Extractor,
  ) {
    this.boss = new PgBoss({
      connectionString: databaseUrl,
      max: JOB_QUEUE_MAX_CONNECTIONS,
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    this.boss.on('error', (error) => {
      this.logger.error(`job queue error: ${error.name}`);
    });
    await this.boss.start();
    await this.boss.createQueue(EXTRACTION_QUEUE, { retryLimit: 0 });
    await this.failRunsLeftRunning();
    await this.boss.work(
      EXTRACTION_QUEUE,
      {
        pollingIntervalSeconds: POLLING_INTERVAL_SECONDS,
        localConcurrency: CONCURRENT_RUNS,
      },
      async (jobs) => {
        for (const job of jobs) {
          const { runId } = jobDataSchema.parse(job.data);
          await runExtraction(this.db, this.extractor, runId, this.logger);
        }
      },
    );
  }

  // A run left running by a stopped process: nothing will ever finish it.
  // A database whose migrations were not applied has no run to fail: the
  // application may be built before the migration (BASE spec).
  private async failRunsLeftRunning(): Promise<void> {
    try {
      await markRunningRunsFailed(this.db);
    } catch (error) {
      if (!isMissingTableError(error)) {
        throw error;
      }
    }
  }

  // Runs before the database module's onApplicationShutdown ends the pool.
  async onModuleDestroy(): Promise<void> {
    await this.boss.stop({ graceful: true });
  }

  async enqueueRun(runId: string): Promise<void> {
    await this.boss.send(EXTRACTION_QUEUE, { runId });
  }
}
