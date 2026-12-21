import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { z } from 'zod';
import { seedDatabase } from '../src/platform/data-loading/load-data.js';
import { createTestApp } from './helpers/create-test-app.js';
import {
  listedMeetingsContents,
  meetingDataFiles,
  writeMeetingFiles,
} from './helpers/meeting-data.js';
import { DEMO_PASSWORD, emailOfSourceId } from './helpers/session-fixtures.js';
import { createTestResources } from './helpers/test-resources.js';
import { meetings } from '../src/db/schema.js';

const listedMeetingSchema = z.object({
  id: z.string(),
  title: z.string(),
  startedAt: z.string(),
  durationMinutes: z.number(),
  organizationName: z.string(),
  ownerName: z.string(),
  access: z.enum(['member', 'outside']),
  accessReason: z.enum(['participant', 'shared']),
});

const meetingsResponseSchema = z.object({
  meetings: z.array(listedMeetingSchema),
});

describe('GET /api/meetings', () => {
  const resources = createTestResources();
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    await resources.release();
  });

  // Loads the invented meetings and starts the application; the meetings are
  // named by their source ids, never by a generated identifier.
  async function startLoadedApp() {
    const database = await resources.migratedDatabase();
    const directory = await resources.dataDir(meetingDataFiles);
    await writeMeetingFiles(directory, listedMeetingsContents);
    await seedDatabase(database.db, 'data', directory);
    app = await createTestApp([], { databaseUrl: database.url });
    const server = app.getHttpServer();
    const sourceIdOfMeeting = new Map(
      (await database.db.select().from(meetings)).map((row) => [
        row.id,
        row.sourceId,
      ]),
    );
    async function listFor(userSourceId: string) {
      const agent = request.agent(server);
      const email = await emailOfSourceId(database.db, userSourceId);
      await agent
        .post('/api/auth/sign-in')
        .send({ email, password: DEMO_PASSWORD })
        .expect(204);
      return agent.get('/api/meetings');
    }
    return { sourceIdOfMeeting, listFor };
  }

  it('MEET-R3: GET /api/meetings lists exactly the meetings of which the user is a participant or a share recipient, most recent first', async () => {
    const { sourceIdOfMeeting, listFor } = await startLoadedApp();
    const expectedByUser: ReadonlyArray<readonly [string, string[]]> = [
      // Owner not listed, participant, and outside recipient: most recent first.
      ['user-test-g2', ['meeting-test-c', 'meeting-test-b', 'meeting-test-a']],
      ['user-test-g3', ['meeting-test-b', 'meeting-test-a']],
      // A member who is only a recipient.
      ['user-test-g4', ['meeting-test-a']],
      ['user-test-d1', ['meeting-test-c']],
      // A recipient of another organization.
      ['user-test-d2', ['meeting-test-a']],
      // The admin of the organization, in no meeting.
      ['user-test-g1', []],
      // A member of the organization, in no meeting.
      ['user-test-g5', []],
    ];

    for (const [userSourceId, expectedSourceIds] of expectedByUser) {
      const response = await listFor(userSourceId);

      expect(response.status).toBe(200);
      const listed = meetingsResponseSchema
        .parse(response.body)
        .meetings.map((meeting) => sourceIdOfMeeting.get(meeting.id));
      expect(listed).toEqual(expectedSourceIds);
    }
  });

  it('MEET-R4: each listed meeting says why the user sees it and whether the user is outside the organization', async () => {
    const { sourceIdOfMeeting, listFor } = await startLoadedApp();
    const expectedByUser = [
      {
        userSourceId: 'user-test-g2',
        entries: [
          {
            source: 'meeting-test-c',
            title: 'Réunion meeting-test-c',
            startedAt: '2026-03-10T13:00:00.000Z',
            organizationName: 'Atelier Test Delta',
            ownerName: 'Irène Testeur',
            access: 'outside',
            accessReason: 'shared',
          },
          {
            source: 'meeting-test-b',
            title: 'Réunion meeting-test-b',
            startedAt: '2026-02-10T09:00:00.000Z',
            organizationName: 'Brasserie Test Gamma',
            ownerName: 'Hugo Testeur',
            access: 'member',
            accessReason: 'participant',
          },
        ],
      },
      {
        // Participant and recipient of meeting b: the reason is participant.
        userSourceId: 'user-test-g3',
        entries: [
          {
            source: 'meeting-test-b',
            title: 'Réunion meeting-test-b',
            startedAt: '2026-02-10T09:00:00.000Z',
            organizationName: 'Brasserie Test Gamma',
            ownerName: 'Hugo Testeur',
            access: 'member',
            accessReason: 'participant',
          },
        ],
      },
      {
        userSourceId: 'user-test-g4',
        entries: [
          {
            source: 'meeting-test-a',
            title: 'Réunion meeting-test-a',
            startedAt: '2026-01-10T09:00:00.000Z',
            organizationName: 'Brasserie Test Gamma',
            ownerName: 'Hugo Testeur',
            access: 'member',
            accessReason: 'shared',
          },
        ],
      },
      {
        userSourceId: 'user-test-d2',
        entries: [
          {
            source: 'meeting-test-a',
            title: 'Réunion meeting-test-a',
            startedAt: '2026-01-10T09:00:00.000Z',
            organizationName: 'Brasserie Test Gamma',
            ownerName: 'Hugo Testeur',
            access: 'outside',
            accessReason: 'shared',
          },
        ],
      },
    ];

    for (const { userSourceId, entries } of expectedByUser) {
      const response = await listFor(userSourceId);

      expect(response.status).toBe(200);
      const body: unknown = response.body;
      const rawEntries = z
        .object({ meetings: z.array(z.record(z.string(), z.unknown())) })
        .parse(body).meetings;
      for (const entry of rawEntries) {
        expect(Object.keys(entry).sort()).toEqual([
          'access',
          'accessReason',
          'durationMinutes',
          'id',
          'organizationName',
          'ownerName',
          'startedAt',
          'title',
        ]);
      }
      const received = meetingsResponseSchema
        .parse(body)
        .meetings.filter((meeting) =>
          entries.some(
            (entry) => entry.source === sourceIdOfMeeting.get(meeting.id),
          ),
        )
        .map((meeting) => ({
          source: sourceIdOfMeeting.get(meeting.id),
          title: meeting.title,
          startedAt: meeting.startedAt,
          organizationName: meeting.organizationName,
          ownerName: meeting.ownerName,
          access: meeting.access,
          accessReason: meeting.accessReason,
        }));
      expect(received).toEqual(entries);
    }
  });
});
