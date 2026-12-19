import type { Database } from '../../core/database/database.js';
import type {
  GrantedMeetingAccess,
  MeetingAccessUser,
} from './meeting-access.js';

// MEET-R5, MEET-R9, MEET-R10: every route carrying :meetingId calls this
// first. Throws ProblemError('not_found') when the user has no access.
export function requireMeetingAccess(
  _db: Database,
  _user: MeetingAccessUser,
  _meetingId: string,
): Promise<GrantedMeetingAccess> {
  throw new Error('not implemented');
}
