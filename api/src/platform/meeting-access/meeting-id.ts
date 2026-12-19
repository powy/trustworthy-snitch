import type { PipeTransform } from '@nestjs/common';

// MEET-R5: the identifier when it is a UUID, null otherwise.
export function parseMeetingId(_value: unknown): string | null {
  throw new Error('not implemented');
}

// For @Param('meetingId', MeetingIdPipe): a value that is not a UUID throws
// ProblemError('not_found'), so it answers like an unknown identifier.
export class MeetingIdPipe implements PipeTransform<unknown, string> {
  transform(_value: unknown): string {
    throw new Error('not implemented');
  }
}
