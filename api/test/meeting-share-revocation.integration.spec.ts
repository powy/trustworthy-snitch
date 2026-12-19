import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { snapshotMeetingTables } from './helpers/meeting-data.js';
import { startOpenedMeetingsApp } from './helpers/opened-meetings-app.js';
import { createTestResources } from './helpers/test-resources.js';

const detailPath = (meetingId: string) => `/api/meetings/${meetingId}`;
const transcriptPath = (meetingId: string) =>
  `/api/meetings/${meetingId}/transcript`;
const sharePath = (meetingId: string, userId: string) =>
  `/api/meetings/${meetingId}/shares/${userId}`;

// The meeting of the tests: owner g2 (recorded as a participant), participant
// g3, shared with g4 (same organization) and d2 (another organization).
describe('revoking a meeting share', () => {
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

  type Started = Awaited<ReturnType<typeof start>>;

  async function listedMeetingIds(
    started: Started,
    userSourceId: string,
  ): Promise<string[]> {
    const agent = await started.agentOf(userSourceId);
    const response = await agent.get('/api/meetings');
    expect(response.status, userSourceId).toBe(200);
    return response.body.meetings.map((meeting: { id: string }) => meeting.id);
  }

  async function shareRecipientIdsOf(
    started: Started,
    meetingId: string,
  ): Promise<string[]> {
    const { shares } = await snapshotMeetingTables(started.database.db);
    return shares
      .filter((share) => share.meetingId === meetingId)
      .map((share) => share.userId)
      .sort();
  }

  async function unknownMeetingBody(started: Started): Promise<unknown> {
    const agent = await started.agentOf('user-test-g2');
    const response = await agent.delete(
      sharePath(randomUUID(), await started.userIdOf('user-test-d2')),
    );
    expect(response.status).toBe(404);
    expect(response.body.code).toBe('not_found');
    return response.body;
  }

  it('MEET-R13: the owner revokes a share outside the organization and the recipient loses access at once', async () => {
    const started = await start();
    const openId = started.meetingIdOf('meeting-test-open');
    const outsideId = await started.userIdOf('user-test-d2');
    const insideId = await started.userIdOf('user-test-g4');
    const owner = await started.agentOf('user-test-g2');

    const revoked = await owner.delete(sharePath(openId, outsideId));

    expect(revoked.status).toBe(204);
    expect(revoked.text).toBe('');
    const recipient = await started.agentOf('user-test-d2');
    const detail = await recipient.get(detailPath(openId));
    expect(detail.status).toBe(404);
    expect(detail.body.code).toBe('not_found');
    const transcript = await recipient.get(transcriptPath(openId));
    expect(transcript.status).toBe(404);
    expect(transcript.body.code).toBe('not_found');
    expect(await listedMeetingIds(started, 'user-test-d2')).not.toContain(
      openId,
    );
    expect(await shareRecipientIdsOf(started, openId)).toEqual([insideId]);
    const ownerView = await owner.get(detailPath(openId));
    expect(ownerView.status).toBe(200);
    expect(
      ownerView.body.shares.map((share: { userId: string }) => share.userId),
    ).toEqual([insideId]);
  });

  it('MEET-R13: the owner revokes a share inside the organization', async () => {
    const started = await start();
    const openId = started.meetingIdOf('meeting-test-open');
    const insideId = await started.userIdOf('user-test-g4');
    const owner = await started.agentOf('user-test-g2');

    const revoked = await owner.delete(sharePath(openId, insideId));

    expect(revoked.status).toBe(204);
    const recipient = await started.agentOf('user-test-g4');
    const detail = await recipient.get(detailPath(openId));
    expect(detail.status).toBe(404);
    expect(detail.body.code).toBe('not_found');
    const transcript = await recipient.get(transcriptPath(openId));
    expect(transcript.status).toBe(404);
    expect(await listedMeetingIds(started, 'user-test-g4')).not.toContain(
      openId,
    );
    const stillShared = await started.agentOf('user-test-d2');
    expect((await stillShared.get(detailPath(openId))).status).toBe(200);
  });

  it('MEET-R13: a member with access who is not the owner gets 403 not_meeting_owner and nothing changes', async () => {
    const started = await start();
    const openId = started.meetingIdOf('meeting-test-open');
    const outsideId = await started.userIdOf('user-test-d2');
    const before = await snapshotMeetingTables(started.database.db);

    for (const userSourceId of ['user-test-g3', 'user-test-g4']) {
      const agent = await started.agentOf(userSourceId);

      const response = await agent.delete(sharePath(openId, outsideId));

      expect(response.status, userSourceId).toBe(403);
      expect(response.body.code, userSourceId).toBe('not_meeting_owner');
      expect(response.body.status, userSourceId).toBe(403);
    }

    expect(await snapshotMeetingTables(started.database.db)).toEqual(before);
    const recipient = await started.agentOf('user-test-d2');
    expect((await recipient.get(detailPath(openId))).status).toBe(200);
  });

  it('MEET-R13: an outside recipient who is not the owner gets 403 not_meeting_owner and nothing changes', async () => {
    const started = await start();
    const openId = started.meetingIdOf('meeting-test-open');
    const insideId = await started.userIdOf('user-test-g4');
    const before = await snapshotMeetingTables(started.database.db);
    const outsideRecipient = await started.agentOf('user-test-d2');

    const response = await outsideRecipient.delete(sharePath(openId, insideId));

    expect(response.status).toBe(403);
    expect(response.body.code).toBe('not_meeting_owner');
    expect(await snapshotMeetingTables(started.database.db)).toEqual(before);
  });

  it('MEET-R13: a user without access gets the 404 of an unknown meeting and nothing changes', async () => {
    const started = await start();
    const openId = started.meetingIdOf('meeting-test-open');
    const outsideId = await started.userIdOf('user-test-d2');
    const unknownBody = await unknownMeetingBody(started);
    const before = await snapshotMeetingTables(started.database.db);

    for (const userSourceId of [
      'user-test-g1',
      'user-test-g5',
      'user-test-d1',
    ]) {
      const agent = await started.agentOf(userSourceId);

      const response = await agent.delete(sharePath(openId, outsideId));

      expect(response.status, userSourceId).toBe(404);
      expect(response.body, userSourceId).toEqual(unknownBody);
    }

    expect(await snapshotMeetingTables(started.database.db)).toEqual(before);
  });

  it('MEET-R13: a share that does not exist answers 404 not_found', async () => {
    const started = await start();
    const openId = started.meetingIdOf('meeting-test-open');
    const outsideId = await started.userIdOf('user-test-d2');
    const unknownBody = await unknownMeetingBody(started);
    const owner = await started.agentOf('user-test-g2');
    const before = await snapshotMeetingTables(started.database.db);

    const notARecipient = await owner.delete(
      sharePath(openId, await started.userIdOf('user-test-g5')),
    );
    const unknownUser = await owner.delete(sharePath(openId, randomUUID()));
    const malformedUser = await owner.delete(sharePath(openId, 'not-a-uuid'));
    const malformedMeeting = await owner.delete(
      sharePath('not-a-uuid', outsideId),
    );

    for (const [label, response] of [
      ['a user who is not a recipient', notARecipient],
      ['an unknown user', unknownUser],
      ['a malformed user identifier', malformedUser],
      ['a malformed meeting identifier', malformedMeeting],
    ] as const) {
      expect(response.status, label).toBe(404);
      expect(response.body, label).toEqual(unknownBody);
    }
    expect(await snapshotMeetingTables(started.database.db)).toEqual(before);

    const first = await owner.delete(sharePath(openId, outsideId));
    const second = await owner.delete(sharePath(openId, outsideId));
    expect(first.status).toBe(204);
    expect(second.status).toBe(404);
    expect(second.body).toEqual(unknownBody);
  });

  it('MEET-R13: revoking touches only that share', async () => {
    const started = await start();
    const openId = started.meetingIdOf('meeting-test-open');
    const outsideId = await started.userIdOf('user-test-d2');
    const before = await snapshotMeetingTables(started.database.db);
    expect(before.shares.length).toBeGreaterThan(1);
    const owner = await started.agentOf('user-test-g2');

    const response = await owner.delete(sharePath(openId, outsideId));

    expect(response.status).toBe(204);
    const after = await snapshotMeetingTables(started.database.db);
    expect(after.meetings).toEqual(before.meetings);
    expect(after.participants).toEqual(before.participants);
    expect(after.externalParticipants).toEqual(before.externalParticipants);
    expect(after.turns).toEqual(before.turns);
    expect(after.shares).toEqual(
      before.shares.filter(
        (share) => !(share.meetingId === openId && share.userId === outsideId),
      ),
    );
  });
});
