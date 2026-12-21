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
  listPendingRunIds,
  markRunningRunsFailed,
} from './extraction.repository.js';
import { runExtraction } from './run-extraction.js';

const EXTRACTION_QUEUE = 'extraction-runs';
// The integration tests start many applications at once.
const JOB_QUEUE_MAX_CONNECTIONS = 3;
const POLLING_INTERVAL_SECONDS = 0.5;
const CONCURRENT_RUNS = 4;

const queueErrorSchema = z.object({
  code: z.string().optional(),
  queue: z.string().optional(),
});

// pg-boss emits plain objects, not always Error instances, and their message
// and stack may hold data: only a string code and the queue name are logged.
function describeQueueError(error: unknown): string {
  const parsed = queueErrorSchema.safeParse(error);
  const code = parsed.success ? (parsed.data.code ?? 'none') : 'none';
  const queue = parsed.success ? (parsed.data.queue ?? 'none') : 'none';
  return `job queue error: code ${code}, queue ${queue}`;
}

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
      this.logger.error(describeQueueError(error));
    });
    await this.boss.start();
    await this.boss.createQueue(EXTRACTION_QUEUE, { retryLimit: 0 });
    await this.recoverRunsLeftBehind();
    await this.boss.work(
      EXTRACTION_QUEUE,
      {
        pollingIntervalSeconds: POLLING_INTERVAL_SECONDS,
        localConcurrency: CONCURRENT_RUNS,
      },
      async (jobs) => {
        for (const job of jobs) {
          const { runId } = jobDataSchema.parse(job.data);
          await this.runOrLog(runId);
        }
      },
    );
  }

  // EXT-R5: an error of the run itself (a database error before the run is
  // marked running) is logged once, with the run identifier and the error's
  // name only.
  private async runOrLog(runId: string): Promise<void> {
    try {
      await runExtraction(this.db, this.extractor, runId, this.logger);
    } catch (error) {
      const errorName = error instanceof Error ? error.name : 'unknown';
      this.logger.error(
        `extraction run ${runId} stopped on an unexpected error (${errorName})`,
      );
    }
  }

  // A run left running by a stopped process: nothing will ever finish it.
  // A run left pending lost its job (the process stopped between the commit
  // and the send): its job is sent again. A duplicate job does nothing,
  // because only a pending run is marked running.
  // Assumes one API process (EXT-D7): a second process starting on the same
  // database fails the runs the first one is executing.
  // A database whose migrations were not applied has no run to recover: the
  // application may be built before the migration (BASE spec).
  private async recoverRunsLeftBehind(): Promise<void> {
    try {
      await markRunningRunsFailed(this.db);
      for (const runId of await listPendingRunIds(this.db)) {
        await this.enqueueRun(runId);
      }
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
