import { setTimeout as delay } from 'node:timers/promises';
import request from 'supertest';
import type { Database } from '../../src/core/database/database.js';
import { z } from 'zod';
import {
  meetingEntry,
  openedMeetingsContents,
  transcriptEntry,
  type MeetingFolderContents,
} from './meeting-data.js';
import { startMeetingsApp } from './opened-meetings-app.js';
import type { createTestResources } from './test-resources.js';

// Users are named by their source ids: g1..g5 of gamma, d1..d2 of delta (see
// meeting-data.ts). Meetings are named by their source ids too.
export const EXTRACT_MEETING = 'meeting-test-extract';
export const FLAKY_MEETING = 'meeting-test-flaky';
export const EMPTY_MEETING = 'meeting-test-empty';
export const OPEN_MEETING = 'meeting-test-open';

// The five turns of the extract meeting, with distinctive texts so that a log
// or a body can be searched for them.
export const EXTRACT_TURNS = [
  {
    speaker: 'Speaker 1',
    start: 0,
    end: 6,
    text: 'Ouverture du comité des recettes de la brasserie.',
  },
  {
    speaker: 'Ismaël Testeur',
    start: 6,
    end: 14.5,
    text: 'Je prépare la fiche des fournisseurs de houblon pour vendredi.',
  },
  {
    speaker: 'Ismaël Testeur',
    start: 14.5,
    end: 20,
    text: 'Je confirme, la fiche part vendredi sans faute.',
  },
  {
    speaker: 'Hugo Testeur',
    start: 20,
    end: 27,
    text: 'Nous brasserons la saison rousse en avril.',
  },
  {
    speaker: 'Zoé Externe',
    start: 27,
    end: 35,
    text: 'Nous retiendrons le papier recyclé pour les étiquettes.',
  },
];

// The items of the recorded result of the extract meeting, in the order of the
// file: five are kept (four actions, one decision), two are dropped.
export const EXTRACT_ITEM_TEXTS = {
  supplierSheet: 'Transmettre la fiche des fournisseurs de houblon',
  seasonalBrew: 'Planifier le brassage de la saison rousse',
  recycledLabels: 'Retenir le papier recyclé pour les étiquettes',
  tankRound: 'Nettoyer les cuves de fermentation',
  unknownTurn: 'Réserver la salle des fêtes',
  noTurn: 'Arrêter la gamme estivale',
  forgedFields: 'Contrôler les filtres de la ligne',
};

export const EXTRACT_RECORDED_RESULT = {
  formatVersion: 1,
  items: [
    {
      type: 'action',
      text: EXTRACT_ITEM_TEXTS.supplierSheet,
      owner: 'ismael  TESTEUR',
      dueText: 'vendredi',
      dueDate: '2026-03-06',
      sourceTurns: [2, 1, 2],
    },
    {
      type: 'action',
      text: EXTRACT_ITEM_TEXTS.seasonalBrew,
      owner: null,
      sourceTurns: [3],
    },
    {
      type: 'decision',
      text: EXTRACT_ITEM_TEXTS.recycledLabels,
      owner: 'Zoé Externe',
      dueText: 'avant la fin du mois',
      sourceTurns: [4],
    },
    {
      type: 'action',
      text: EXTRACT_ITEM_TEXTS.tankRound,
      owner: 'Speaker 1',
      sourceTurns: [0],
    },
    {
      type: 'action',
      text: EXTRACT_ITEM_TEXTS.unknownTurn,
      owner: null,
      sourceTurns: [99],
    },
    {
      type: 'decision',
      text: EXTRACT_ITEM_TEXTS.noTurn,
      owner: null,
      sourceTurns: [],
    },
    {
      type: 'action',
      text: EXTRACT_ITEM_TEXTS.forgedFields,
      owner: 'Jeanne',
      sourceTurns: [0],
      status: 'done',
      reviewState: 'validated',
      actionStatus: 'done',
      origin: 'human',
      touchedByHuman: true,
    },
  ],
};

export const FLAKY_ITEM_TEXT = 'Relancer le transporteur';

export const FLAKY_RECORDED_RESULT = {
  formatVersion: 1,
  items: [
    {
      type: 'action',
      text: FLAKY_ITEM_TEXT,
      owner: 'Ismaël Testeur',
      sourceTurns: [0],
    },
  ],
  simulate: { failFirstAttempt: true },
};

export const EMPTY_RECORDED_RESULT = { formatVersion: 1, items: [] };

const SHORT_TRANSCRIPT = [
  { speaker: 'Hugo Testeur', start: 0, end: 5.5, text: 'Rien à signaler.' },
  { speaker: 'Ismaël Testeur', start: 5.5, end: 9, text: 'Merci à tous.' },
];

// The three meetings of the opening tests, plus the three of the extraction
// tests (all gamma, owner g2, who is not a participant):
// - extract: participants g3 and g4, two external participants, shared with d2
//   (outside), five turns;
// - flaky and empty: participant g3.
export const extractionMeetingsContents: MeetingFolderContents = {
  meetings: [
    ...openedMeetingsContents.meetings,
    meetingEntry({
      id: EXTRACT_MEETING,
      started_at: '2026-03-02T09:00:00Z',
      owner_id: 'user-test-g2',
      participant_ids: ['user-test-g3', 'user-test-g4'],
      external_participants: [
        { name: 'Zoé Externe', company: null, title: null },
        { name: 'Albert Externe', company: null, title: null },
      ],
      shared_with: ['user-test-d2'],
    }),
    meetingEntry({
      id: FLAKY_MEETING,
      started_at: '2026-03-03T09:00:00Z',
      owner_id: 'user-test-g2',
      participant_ids: ['user-test-g3'],
    }),
    meetingEntry({
      id: EMPTY_MEETING,
      started_at: '2026-03-04T09:00:00Z',
      owner_id: 'user-test-g2',
      participant_ids: ['user-test-g3'],
    }),
  ],
  transcripts: {
    ...openedMeetingsContents.transcripts,
    [`transcripts/${EXTRACT_MEETING}.json`]: transcriptEntry(
      EXTRACT_MEETING,
      EXTRACT_TURNS,
    ),
    [`transcripts/${FLAKY_MEETING}.json`]: transcriptEntry(
      FLAKY_MEETING,
      SHORT_TRANSCRIPT,
    ),
    [`transcripts/${EMPTY_MEETING}.json`]: transcriptEntry(
      EMPTY_MEETING,
      SHORT_TRANSCRIPT,
    ),
  },
};

// The recorded results by file name: the open and private meetings have none.
export const extractionRecordedResults: Readonly<Record<string, unknown>> = {
  [`${EXTRACT_MEETING}.json`]: EXTRACT_RECORDED_RESULT,
  [`${FLAKY_MEETING}.json`]: FLAKY_RECORDED_RESULT,
  [`${EMPTY_MEETING}.json`]: EMPTY_RECORDED_RESULT,
};

const runStatusSchema = z.enum(['pending', 'running', 'done', 'failed']);

// Exact keys: a missing or an extra key fails.
export const runSchema = z.strictObject({
  id: z.string(),
  status: runStatusSchema,
  attempt: z.number(),
  extractor: z.enum(['replay', 'llm']),
  errorCode: z.string().nullable(),
  actionCount: z.number(),
  decisionCount: z.number(),
  droppedItems: z.number(),
  inputTokens: z.number().nullable(),
  outputTokens: z.number().nullable(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
});

export type RunBody = z.infer<typeof runSchema>;

export const runResponseSchema = z.strictObject({ run: runSchema });
export const latestRunResponseSchema = z.strictObject({
  run: runSchema.nullable(),
});

export const itemSchema = z.strictObject({
  id: z.string(),
  type: z.enum(['action', 'decision']),
  text: z.string(),
  owner: z.union([
    z.strictObject({
      kind: z.enum(['user', 'external']),
      id: z.string(),
      name: z.string(),
    }),
    z.strictObject({ kind: z.literal('name'), name: z.string() }),
  ]),
  ownerIsDefault: z.boolean(),
  dueText: z.string().nullable(),
  dueDate: z.string().nullable(),
  actionStatus: z.enum(['open', 'done', 'dropped']).nullable(),
  reviewState: z.enum(['proposed', 'validated', 'rejected']),
  origin: z.enum(['machine', 'human']),
  newerExtraction: z.boolean(),
  sourceTurns: z.array(z.number()),
  lastEditedBy: z.strictObject({ name: z.string() }).nullable(),
  lastEditedAt: z.string().nullable(),
});

export type ItemBody = z.infer<typeof itemSchema>;

export const itemsResponseSchema = z.strictObject({
  items: z.array(itemSchema),
});

export const extractionsPath = (meetingId: string) =>
  `/api/meetings/${meetingId}/extractions`;
export const latestExtractionPath = (meetingId: string) =>
  `/api/meetings/${meetingId}/extractions/latest`;
export const itemsPath = (meetingId: string) =>
  `/api/meetings/${meetingId}/items`;

export type UserAgent = ReturnType<typeof request.agent>;

const POLL_INTERVAL_MS = 50;
const POLL_TIMEOUT_MS = 10_000;

async function latestRunOf(
  agent: UserAgent,
  meetingId: string,
): Promise<RunBody | null> {
  const response = await agent.get(latestExtractionPath(meetingId));
  expect(response.status).toBe(200);
  return latestRunResponseSchema.parse(response.body).run;
}

// Polls GET .../extractions/latest every 50 ms until the run satisfies the
// condition. Fails after 10 seconds, with the last status seen.
async function waitForRun(
  agent: UserAgent,
  meetingId: string,
  isAwaited: (run: RunBody) => boolean,
  description: string,
): Promise<RunBody> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  let lastStatus = 'no run';
  while (Date.now() < deadline) {
    const run = await latestRunOf(agent, meetingId);
    if (run !== null && isAwaited(run)) {
      return run;
    }
    lastStatus = run === null ? 'no run' : run.status;
    await delay(POLL_INTERVAL_MS);
  }
  throw new Error(`the run was not ${description} in time: ${lastStatus}`);
}

export function waitForRunToFinish(
  agent: UserAgent,
  meetingId: string,
): Promise<RunBody> {
  return waitForRun(
    agent,
    meetingId,
    (run) => run.status === 'done' || run.status === 'failed',
    'finished',
  );
}

export function waitForRunToBeRunning(
  agent: UserAgent,
  meetingId: string,
): Promise<RunBody> {
  return waitForRun(
    agent,
    meetingId,
    (run) => run.status === 'running',
    'running',
  );
}

// Posts a start request and answers the response: its status is the
// caller's to check.
export async function startRun(
  agent: UserAgent,
  meetingId: string,
): Promise<request.Response> {
  return agent.post(extractionsPath(meetingId));
}

// Loads the invented meetings and their recorded results, then starts the
// application with the replay extractor waiting replayDelayMs (50 by default).
// beforeStart may change the seeded database before the application starts.
export async function startExtractionApp(
  resources: ReturnType<typeof createTestResources>,
  options: Readonly<{
    replayDelayMs?: number;
    beforeStart?: (db: Database) => Promise<void>;
  }> = {},
) {
  return startMeetingsApp(resources, {
    contents: extractionMeetingsContents,
    recordedResults: extractionRecordedResults,
    configOverrides:
      options.replayDelayMs === undefined
        ? {}
        : { replayDelayMs: options.replayDelayMs },
    beforeStart: options.beforeStart,
  });
}
