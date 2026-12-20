import type { PipeTransform } from '@nestjs/common';
import { z } from 'zod';
import { ProblemError } from '../../core/problem-details/problem-details.js';

const itemIdSchema = z.uuid();

// For @Param('itemId', ItemIdPipe): a value that is not a UUID throws
// ProblemError('not_found'), so it answers like an unknown item. A feature
// never imports another feature, so sharing has its own copy.
export class ItemIdPipe implements PipeTransform<unknown, string> {
  transform(value: unknown): string {
    const parsed = itemIdSchema.safeParse(value);
    if (!parsed.success) {
      throw new ProblemError('not_found');
    }
    return parsed.data;
  }
}
