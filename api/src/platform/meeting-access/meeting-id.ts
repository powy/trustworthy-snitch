import type { PipeTransform } from '@nestjs/common';
import { z } from 'zod';
import { ProblemError } from '../../core/problem-details/problem-details.js';

const meetingIdSchema = z.uuid();

// MEET-R5: the identifier when it is a UUID, null otherwise.
export function parseMeetingId(value: unknown): string | null {
  const parsed = meetingIdSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

// For @Param('meetingId', MeetingIdPipe): a value that is not a UUID throws
// ProblemError('not_found'), so it answers like an unknown identifier.
export class MeetingIdPipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    const meetingId = parseMeetingId(value);
    if (meetingId === null) {
      throw new ProblemError('not_found');
    }
    return meetingId;
  }
}
