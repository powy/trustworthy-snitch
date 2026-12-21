import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { z } from 'zod';
import { startOpenedMeetingsApp } from './helpers/opened-meetings-app.js';
import { createTestResources } from './helpers/test-resources.js';

const detailPath = (meetingId: string) => `/api/meetings/${meetingId}`;
const transcriptPath = (meetingId: string) =>
  `/api/meetings/${meetingId}/transcript`;

const personSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  title: z.string().nullable(),
});
const externalPersonSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  company: z.string().nullable(),
  title: z.string().nullable(),
});
const detailSchema = z.strictObject({
  id: z.string(),
  title: z.string(),
  startedAt: z.string(),
  durationMinutes: z.number(),
  languages: z.array(z.string()),
  source: z.enum(['assistant', 'import']),
  organizationName: z.string(),
  owner: z.strictObject({ id: z.string(), name: z.string() }),
  access: z.enum(['member', 'outside']),
  accessReason: z.enum(['participant', 'shared']),
  participants: z.array(personSchema),
  externalParticipants: z.array(externalPersonSchema),
  shares: z
    .array(
      z.strictObject({
        userId: z.string(),
        name: z.string(),
        outsideOrganization: z.boolean(),
      }),
    )
    .optional(),
});
const transcriptSchema = z.object({
  turns: z.array(
    z.object({
      index: z.number(),
      speaker: z.string(),
      startSeconds: z.number(),
      endSeconds: z.number(),
      text: z.string(),
    }),
  ),
});

const EXPECTED_EXTERNAL_PARTICIPANTS = [
  { name: 'Albert Externe', company: null, title: null },
  {
    name: 'Zoé Externe',
    company: 'Société Test Epsilon',
    title: 'Consultante',
  },
];

function withoutIds(entries: ReadonlyArray<{ id: string }>) {
  return entries.map(({ id: _id, ...rest }) => rest);
}

describe('opening a meeting', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  async function start() {
    const started = await startOpenedMeetingsApp(resources);
    app = started.app;
    return started;
  }

  it('MEET-R5: GET /api/meetings/:meetingId answers the meeting to a participant, a member recipient and an outside recipient', async () => {
    const { meetingIdOf, userIdOf, agentOf } = await start();
    const openId = meetingIdOf('meeting-test-open');
    const ownerId = await userIdOf('user-test-g2');
    const expectedByUser = [
      // The owner is not listed in the file: recorded as a participant.
      ['user-test-g2', 'member', 'participant'],
      ['user-test-g3', 'member', 'participant'],
      ['user-test-g4', 'member', 'shared'],
      ['user-test-d2', 'outside', 'shared'],
    ] as const;

    for (const [userSourceId, access, accessReason] of expectedByUser) {
      const agent = await agentOf(userSourceId);

      const response = await agent.get(detailPath(openId));

      expect(response.status, userSourceId).toBe(200);
      const detail = detailSchema.parse(response.body);
      expect(detail, userSourceId).toMatchObject({
        id: openId,
        title: 'Réunion meeting-test-open',
        startedAt: '2026-02-03T09:00:00.000Z',
        durationMinutes: 45,
        languages: ['fr', 'en'],
        source: 'import',
        organizationName: 'Brasserie Test Gamma',
        owner: { id: ownerId, name: 'Hugo Testeur' },
        access,
        accessReason,
      });
    }
  });

  it('MEET-R5: an unknown identifier, a malformed one and a meeting without access answer the same 404 body', async () => {
    const { meetingIdOf, agentOf } = await start();
    const agent = await agentOf('user-test-g5');

    const unknown = await agent.get(detailPath(randomUUID()));
    const withoutAccess = await agent.get(
      detailPath(meetingIdOf('meeting-test-open')),
    );
    const malformed = await agent.get(detailPath('not-a-uuid'));

    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe('not_found');
    expect(withoutAccess.status).toBe(404);
    expect(withoutAccess.body).toEqual(unknown.body);
    expect(malformed.status).toBe(404);
    expect(malformed.body).toEqual(unknown.body);
  });

  it('MEET-R6: a member sees participants, external participants and shares, each share saying whether its recipient is outside', async () => {
    const { meetingIdOf, userIdOf, agentOf } = await start();
    const agent = await agentOf('user-test-g4');

    const response = await agent.get(
      detailPath(meetingIdOf('meeting-test-open')),
    );

    expect(response.status).toBe(200);
    expect(Object.keys(response.body).sort()).toEqual([
      'access',
      'accessReason',
      'durationMinutes',
      'externalParticipants',
      'id',
      'languages',
      'organizationName',
      'owner',
      'participants',
      'shares',
      'source',
      'startedAt',
      'title',
    ]);
    const detail = detailSchema.parse(response.body);
    // Ordered by name: Hugo (the owner), then Ismaël.
    expect(detail.participants).toEqual([
      {
        id: await userIdOf('user-test-g2'),
        name: 'Hugo Testeur',
        title: null,
      },
      {
        id: await userIdOf('user-test-g3'),
        name: 'Ismaël Testeur',
        title: null,
      },
    ]);
    expect(withoutIds(detail.externalParticipants)).toEqual(
      EXPECTED_EXTERNAL_PARTICIPANTS,
    );
    expect(detail.externalParticipants.every((entry) => entry.id !== '')).toBe(
      true,
    );
    // Ordered by name: Jeanne (gamma), then Léon (delta).
    expect(detail.shares).toEqual([
      {
        userId: await userIdOf('user-test-g4'),
        name: 'Jeanne Testeur',
        outsideOrganization: false,
      },
      {
        userId: await userIdOf('user-test-d2'),
        name: 'Léon Testeur',
        outsideOrganization: true,
      },
    ]);
  });

  it('MEET-R7: an outside recipient sees the meeting, its participants and external participants, not the shares', async () => {
    const { meetingIdOf, userIdOf, agentOf } = await start();
    const agent = await agentOf('user-test-d2');

    const response = await agent.get(
      detailPath(meetingIdOf('meeting-test-open')),
    );

    expect(response.status).toBe(200);
    expect('shares' in response.body).toBe(false);
    expect(Object.keys(response.body).sort()).toEqual([
      'access',
      'accessReason',
      'durationMinutes',
      'externalParticipants',
      'id',
      'languages',
      'organizationName',
      'owner',
      'participants',
      'source',
      'startedAt',
      'title',
    ]);
    const detail = detailSchema.parse(response.body);
    expect(detail.participants).toEqual([
      {
        id: await userIdOf('user-test-g2'),
        name: 'Hugo Testeur',
        title: null,
      },
      {
        id: await userIdOf('user-test-g3'),
        name: 'Ismaël Testeur',
        title: null,
      },
    ]);
    expect(withoutIds(detail.externalParticipants)).toEqual(
      EXPECTED_EXTERNAL_PARTICIPANTS,
    );
  });

  it('MEET-R8: GET /api/meetings/:meetingId/transcript answers the turns in order to a user with access', async () => {
    const { meetingIdOf, agentOf } = await start();
    const openId = meetingIdOf('meeting-test-open');

    for (const userSourceId of [
      'user-test-g2',
      'user-test-g4',
      'user-test-d2',
    ]) {
      const agent = await agentOf(userSourceId);

      const response = await agent.get(transcriptPath(openId));

      expect(response.status, userSourceId).toBe(200);
      expect(Object.keys(response.body), userSourceId).toEqual(['turns']);
      for (const turn of response.body.turns) {
        expect(Object.keys(turn).sort()).toEqual([
          'endSeconds',
          'index',
          'speaker',
          'startSeconds',
          'text',
        ]);
      }
      expect(transcriptSchema.parse(response.body).turns, userSourceId).toEqual(
        [
          {
            index: 0,
            speaker: 'Hugo Testeur',
            startSeconds: 0,
            endSeconds: 4.5,
            text: 'Bonjour à tous.',
          },
          {
            index: 1,
            speaker: 'Zoé Externe',
            startSeconds: 4.5,
            endSeconds: 9.25,
            text: 'Merci de nous recevoir.',
          },
          {
            index: 2,
            speaker: 'Speaker 1',
            startSeconds: 9.25,
            endSeconds: 15,
            text: 'Commençons.',
          },
        ],
      );
    }
  });

  it('MEET-R8: the transcript answers 404 to any other user', async () => {
    const { meetingIdOf, agentOf } = await start();
    const openId = meetingIdOf('meeting-test-open');
    const unknownAgent = await agentOf('user-test-g2');
    const unknownBody = (await unknownAgent.get(transcriptPath(randomUUID())))
      .body;
    expect(unknownBody.code).toBe('not_found');

    for (const userSourceId of [
      'user-test-g1',
      'user-test-g5',
      'user-test-d1',
    ]) {
      const agent = await agentOf(userSourceId);

      const response = await agent.get(transcriptPath(openId));

      expect(response.status, userSourceId).toBe(404);
      expect(response.body, userSourceId).toEqual(unknownBody);
    }
    const agent = await agentOf('user-test-g1');
    const unknown = await agent.get(transcriptPath(randomUUID()));
    const malformed = await agent.get(transcriptPath('not-a-uuid'));
    expect(unknown.status).toBe(404);
    expect(unknown.body).toEqual(unknownBody);
    expect(malformed.status).toBe(404);
    expect(malformed.body).toEqual(unknownBody);
  });
});
