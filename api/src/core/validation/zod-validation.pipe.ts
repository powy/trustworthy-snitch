import { PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';
import { InvalidRequestError } from './invalid-request.error.js';

export class ZodValidationPipe<Output> implements PipeTransform<
  unknown,
  Output
> {
  constructor(readonly schema: ZodType<Output>) {}

  transform(value: unknown): Output {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      throw new InvalidRequestError(parsed.error.issues);
    }
    return parsed.data;
  }
}
