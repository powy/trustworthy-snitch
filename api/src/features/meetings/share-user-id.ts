import type { PipeTransform } from '@nestjs/common';
import { z } from 'zod';
import { ProblemError } from '../../core/problem-details/problem-details.js';

const shareUserIdSchema = z.uuid();

// For @Param('userId', ShareUserIdPipe): a value that is not a UUID cannot name
// a share, so it throws ProblemError('not_found') (same answer as a share that
// does not exist).
export class ShareUserIdPipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    const parsed = shareUserIdSchema.safeParse(value);
    if (!parsed.success) {
      throw new ProblemError('not_found');
    }
    return parsed.data;
  }
}
