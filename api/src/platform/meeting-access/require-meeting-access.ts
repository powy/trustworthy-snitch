import type { Database } from '../../core/database/database.js';
import { ProblemError } from '../../core/problem-details/problem-details.js';
import {
  grantedMeetingAccessOf,
  grantedMemberAccessOf,
  type GrantedMeetingAccess,
  type MeetingAccessUser,
} from './meeting-access.js';
import { findMeetingAccessFacts } from './meeting-access.repository.js';

// MEET-R5, MEET-R9, MEET-R10: every route carrying :meetingId calls this
// first. Throws ProblemError('not_found') when the user has no access, the
// same answer as for an unknown meeting.
export async function requireMeetingAccess(
  db: Database,
  user: MeetingAccessUser,
  meetingId: string,
): Promise<GrantedMeetingAccess> {
  const facts = await findMeetingAccessFacts(db, meetingId);
  const granted = grantedMeetingAccessOf(user, facts);
  if (granted === null) {
    throw new ProblemError('not_found');
  }
  return granted;
}

// EXT-R1, EXT-R17, EXT-R18: like requireMeetingAccess, but only a member
// passes. A user outside the organization and a user without access get the
// same ProblemError('not_found').
export async function requireMeetingMemberAccess(
  db: Database,
  user: MeetingAccessUser,
  meetingId: string,
): Promise<GrantedMeetingAccess> {
  const facts = await findMeetingAccessFacts(db, meetingId);
  const granted = grantedMemberAccessOf(user, facts);
  if (granted === null) {
    throw new ProblemError('not_found');
  }
  return granted;
}
