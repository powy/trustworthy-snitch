import type { PipeTransform } from '@nestjs/common';

// For @Param('userId', ShareUserIdPipe): a value that is not a UUID cannot name
// a share, so it throws ProblemError('not_found') (same answer as a share that
// does not exist).
export class ShareUserIdPipe implements PipeTransform<unknown, string> {
  transform(_value: unknown): string {
    throw new Error('not implemented');
  }
}
