import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { meetings } from '../../src/db/schema.js';
import { seedDatabase } from '../../src/platform/data-loading/load-data.js';
import { createTestApp } from './create-test-app.js';
import {
  meetingDataFiles,
  openedMeetingsContents,
  writeMeetingFiles,
} from './meeting-data.js';
import { userIdOfSourceId } from './session-fixtures.js';
import type { createTestResources } from './test-resources.js';

// Loads the invented opened meetings and starts the application. Meetings and
// users are named by their source ids, never by a generated identifier.
export async function startOpenedMeetingsApp(
  resources: ReturnType<typeof createTestResources>,
) {
  const database = await resources.migratedDatabase();
  const directory = await resources.dataDir(meetingDataFiles);
  await writeMeetingFiles(directory, openedMeetingsContents);
  await seedDatabase(database.db, 'data', directory);
  const app: NestExpressApplication = await createTestApp([], {
    databaseUrl: database.url,
  });
  const server = app.getHttpServer();
  const meetingRows = await database.db.select().from(meetings);

  function meetingIdOf(meetingSourceId: string): string {
    const row = meetingRows.find(
      (candidate) => candidate.sourceId === meetingSourceId,
    );
    if (row === undefined) {
      throw new Error(`no meeting was loaded under ${meetingSourceId}`);
    }
    return row.id;
  }

  // An agent that chose the user, so that its requests carry the cookie.
  async function agentOf(userSourceId: string) {
    const agent = request.agent(server);
    const userId = await userIdOfSourceId(database.db, userSourceId);
    await agent.post('/api/session').send({ userId }).expect(204);
    return agent;
  }

  async function userIdOf(userSourceId: string): Promise<string> {
    return userIdOfSourceId(database.db, userSourceId);
  }

  // What a request for an unknown meeting answers, to compare other 404s with.
  async function unknownMeetingBodyFor(
    userSourceId: string,
    pathOf: (meetingId: string) => string,
  ): Promise<unknown> {
    const agent = await agentOf(userSourceId);
    const response = await agent.get(pathOf(randomUUID()));
    expect(response.status).toBe(404);
    return response.body;
  }

  return {
    app,
    server,
    database,
    meetingIdOf,
    userIdOf,
    agentOf,
    unknownMeetingBodyFor,
  };
}
