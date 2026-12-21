import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { Config } from '../../src/core/config/config.js';
import type { Database } from '../../src/core/database/database.js';
import { meetings } from '../../src/db/schema.js';
import { seedDatabase } from '../../src/platform/data-loading/load-data.js';
import { createTestApp } from './create-test-app.js';
import {
  meetingDataFiles,
  openedMeetingsContents,
  writeMeetingFiles,
  type MeetingFolderContents,
} from './meeting-data.js';
import {
  DEMO_PASSWORD,
  emailOfSourceId,
  userIdOfSourceId,
} from './session-fixtures.js';
import type { createTestResources } from './test-resources.js';

export type MeetingsAppOptions = Readonly<{
  contents: MeetingFolderContents;
  // Recorded results by file name inside the extractions/ folder.
  recordedResults?: Readonly<Record<string, unknown>>;
  configOverrides?: Partial<Config>;
  // Providers the application uses in place of its own (a fake model).
  providerOverrides?: ReadonlyArray<
    Readonly<{ token: symbol; value: unknown }>
  >;
  // Runs on the seeded database, before the application starts.
  beforeStart?: (db: Database) => Promise<void>;
}>;

export async function writeRecordedResults(
  directory: string,
  recordedResults: Readonly<Record<string, unknown>>,
): Promise<void> {
  const extractionsDirectory = join(directory, 'extractions');
  await mkdir(extractionsDirectory, { recursive: true });
  for (const [fileName, content] of Object.entries(recordedResults)) {
    await writeFile(
      join(extractionsDirectory, fileName),
      typeof content === 'string' ? content : JSON.stringify(content),
    );
  }
}

// Loads the invented meetings and starts the application. Meetings and
// users are named by their source ids, never by a generated identifier.
export async function startMeetingsApp(
  resources: ReturnType<typeof createTestResources>,
  options: MeetingsAppOptions,
) {
  const database = await resources.migratedDatabase();
  const directory = await resources.dataDir(meetingDataFiles);
  await writeMeetingFiles(directory, options.contents);
  if (options.recordedResults !== undefined) {
    await writeRecordedResults(directory, options.recordedResults);
  }
  await seedDatabase(database.db, 'data', directory);
  await options.beforeStart?.(database.db);
  const app: NestExpressApplication = await createTestApp(
    [],
    { ...options.configOverrides, databaseUrl: database.url },
    options.providerOverrides,
  );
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

  // An agent signed in as the user, so that its requests carry the session.
  async function agentOf(userSourceId: string) {
    const agent = request.agent(server);
    const email = await emailOfSourceId(database.db, userSourceId);
    await agent
      .post('/api/auth/sign-in')
      .send({ email, password: DEMO_PASSWORD })
      .expect(204);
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

export function startOpenedMeetingsApp(
  resources: ReturnType<typeof createTestResources>,
) {
  return startMeetingsApp(resources, { contents: openedMeetingsContents });
}
