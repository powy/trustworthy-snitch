import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProperty,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { Database } from '../../core/database/database.js';
import { DATABASE } from '../../core/database/database.module.js';
import { ProblemError } from '../../core/problem-details/problem-details.js';
import { CurrentUserParam } from '../../platform/current-user/current-user.decorator.js';
import type { CurrentUser } from '../../platform/current-user/current-user.js';
import { MeetingIdPipe } from '../../platform/meeting-access/meeting-id.js';
import { requireMeetingMemberAccess } from '../../platform/meeting-access/require-meeting-access.js';
import { decideExtractionStart } from './extraction-start.js';
import { ExtractionJobs } from './extraction-jobs.js';
import {
  countRunItems,
  findLatestRun,
  insertPendingRun,
  isOneInProgressViolation,
  listMeetingTurns,
  markRunFailed,
} from './extraction.repository.js';
import { EXTRACTOR, PROMPT_VERSION, type Extractor } from './extractor.js';
import { inputFingerprintOf } from './input-fingerprint.js';
import {
  RUN_ERROR_CODES,
  latestRunFactsOf,
  runResponseOf,
  type ExtractionRunRow,
  type RunErrorCode,
  type RunResponse,
} from './run-response.js';

class ExtractionRunResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['pending', 'running', 'done', 'failed'] })
  status!: 'pending' | 'running' | 'done' | 'failed';

  @ApiProperty({ type: Number })
  attempt!: number;

  @ApiProperty({ enum: ['replay', 'llm'] })
  extractor!: 'replay' | 'llm';

  @ApiProperty({
    type: String,
    // OpenAPI 3.0: a nullable enum lists null among its values, or the
    // generated client drops the null.
    enum: [...RUN_ERROR_CODES, null],
    nullable: true,
  })
  errorCode!: RunErrorCode | null;

  @ApiProperty({ type: Number })
  actionCount!: number;

  @ApiProperty({ type: Number })
  decisionCount!: number;

  @ApiProperty({ type: Number })
  droppedItems!: number;

  @ApiProperty({ type: Number, nullable: true })
  inputTokens!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  outputTokens!: number | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  startedAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  finishedAt!: string | null;
}

class StartExtractionResponse {
  @ApiProperty({ type: ExtractionRunResponse })
  run!: ExtractionRunResponse;
}

class LatestExtractionResponse {
  @ApiProperty({ type: ExtractionRunResponse, nullable: true })
  run!: ExtractionRunResponse | null;
}

type StartedRun = Readonly<{ run: ExtractionRunRow; isNew: boolean }>;

@Controller('meetings/:meetingId/extractions')
export class ExtractionController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(EXTRACTOR) private readonly extractor: Extractor,
    private readonly jobs: ExtractionJobs,
  ) {}

  @Post()
  @HttpCode(202)
  @ApiOperation({
    operationId: 'startExtraction',
    summary:
      'Starts the extraction of a meeting, or answers the run already done from the same inputs',
  })
  @ApiParam({ name: 'meetingId', type: String, format: 'uuid' })
  @ApiAcceptedResponse({ type: StartExtractionResponse })
  @ApiOkResponse({ type: StartExtractionResponse })
  @ApiConflictResponse({ description: 'An extraction is already in progress' })
  async startExtraction(
    @CurrentUserParam() currentUser: CurrentUser,
    @Param('meetingId', MeetingIdPipe) meetingId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ run: RunResponse }> {
    await requireMeetingMemberAccess(this.db, currentUser, meetingId);
    const { run, isNew } = await this.createOrReuseRun(currentUser, meetingId);
    if (!isNew) {
      response.status(200);
      return { run: runResponseOf(run, await countRunItems(this.db, run)) };
    }
    await this.enqueueOrFail(run);
    return { run: runResponseOf(run, { actionCount: 0, decisionCount: 0 }) };
  }

  @Get('latest')
  @ApiOperation({
    operationId: 'getLatestExtraction',
    summary: 'The latest extraction run of a meeting, or null',
  })
  @ApiParam({ name: 'meetingId', type: String, format: 'uuid' })
  @ApiOkResponse({ type: LatestExtractionResponse })
  async getLatestExtraction(
    @CurrentUserParam() currentUser: CurrentUser,
    @Param('meetingId', MeetingIdPipe) meetingId: string,
  ): Promise<{ run: RunResponse | null }> {
    await requireMeetingMemberAccess(this.db, currentUser, meetingId);
    const run = await findLatestRun(this.db, meetingId);
    if (run === null) {
      return { run: null };
    }
    return { run: runResponseOf(run, await countRunItems(this.db, run)) };
  }

  // EXT-R2, EXT-R3, EXT-R4: reads the latest run and decides in one
  // transaction. No external call happens inside it (rule 10).
  private async createOrReuseRun(
    currentUser: CurrentUser,
    meetingId: string,
  ): Promise<StartedRun> {
    const turns = await listMeetingTurns(this.db, meetingId);
    const inputFingerprint = inputFingerprintOf({
      turns,
      extractor: this.extractor.name,
      model: this.extractor.model,
      promptVersion: PROMPT_VERSION,
    });
    try {
      return await this.db.transaction(async (transaction) => {
        const latest = await findLatestRun(transaction, meetingId);
        const decision = decideExtractionStart(
          latest === null ? null : latestRunFactsOf(latest),
          inputFingerprint,
        );
        if (decision.kind === 'in_progress') {
          throw new ProblemError('extraction_in_progress');
        }
        if (decision.kind === 'reuse') {
          if (latest === null) {
            throw new Error('A run is reused although there is none.');
          }
          return { run: latest, isNew: false };
        }
        const run = await insertPendingRun(transaction, {
          organizationId: currentUser.organization.id,
          meetingId,
          attempt: decision.attempt,
          extractor: this.extractor.name,
          model: this.extractor.model,
          promptVersion: PROMPT_VERSION,
          inputFingerprint,
          requestedBy: currentUser.id,
        });
        return { run, isNew: true };
      });
    } catch (error) {
      if (isOneInProgressViolation(error)) {
        throw new ProblemError('extraction_in_progress');
      }
      throw error;
    }
  }

  // The run is committed before it is sent to the job queue: a worker never
  // looks for a run that does not exist yet.
  private async enqueueOrFail(run: ExtractionRunRow): Promise<void> {
    try {
      await this.jobs.enqueueRun(run.id);
    } catch (error) {
      await markRunFailed(this.db, run.id, 'pending', 'internal_error');
      throw error;
    }
  }
}
