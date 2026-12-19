import type { Database } from '../../core/database/database.js';
import type { MeetingAccessFacts } from './meeting-access.js';

// Null when no such meeting exists.
export function findMeetingAccessFacts(
  _db: Database,
  _meetingId: string,
): Promise<MeetingAccessFacts | null> {
  throw new Error('not implemented');
}
