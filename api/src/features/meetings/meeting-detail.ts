import type { GrantedMeetingAccess } from '../../platform/meeting-access/meeting-access.js';

export type MeetingDetailRows = Readonly<{
  meeting: Readonly<{
    id: string;
    title: string;
    startedAt: Date;
    durationMinutes: number;
    languages: readonly string[];
    source: 'assistant' | 'import';
    organizationId: string;
    organizationName: string;
    owner: Readonly<{ id: string; name: string }>;
  }>;
  participants: ReadonlyArray<
    Readonly<{ id: string; name: string; title: string | null }>
  >;
  externalParticipants: ReadonlyArray<
    Readonly<{
      id: string;
      name: string;
      company: string | null;
      title: string | null;
    }>
  >;
  shares: ReadonlyArray<
    Readonly<{ userId: string; name: string; organizationId: string }>
  >;
}>;

export type MeetingDetail = Readonly<{
  id: string;
  title: string;
  startedAt: string;
  durationMinutes: number;
  languages: readonly string[];
  source: 'assistant' | 'import';
  organizationName: string;
  owner: Readonly<{ id: string; name: string }>;
  access: 'member' | 'outside';
  accessReason: 'participant' | 'shared';
  participants: MeetingDetailRows['participants'];
  externalParticipants: MeetingDetailRows['externalParticipants'];
  shares?: ReadonlyArray<
    Readonly<{ userId: string; name: string; outsideOrganization: boolean }>
  >;
}>;

// MEET-R6, MEET-R7: `shares` is present for member access only (the key is
// absent for outside); outsideOrganization is true when the recipient's
// organization differs from the meeting's.
export function meetingDetailOf(
  granted: GrantedMeetingAccess,
  rows: MeetingDetailRows,
): MeetingDetail {
  const { meeting } = rows;
  const detail = {
    id: meeting.id,
    title: meeting.title,
    startedAt: meeting.startedAt.toISOString(),
    durationMinutes: meeting.durationMinutes,
    languages: meeting.languages,
    source: meeting.source,
    organizationName: meeting.organizationName,
    owner: meeting.owner,
    access: granted.access,
    accessReason: granted.accessReason,
    participants: rows.participants,
    externalParticipants: rows.externalParticipants,
  };
  if (granted.access === 'outside') {
    return detail;
  }
  return {
    ...detail,
    shares: rows.shares.map((share) => ({
      userId: share.userId,
      name: share.name,
      outsideOrganization: share.organizationId !== meeting.organizationId,
    })),
  };
}
