import { PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

export class ZodValidationPipe<Output> implements PipeTransform<
  unknown,
  Output
> {
  constructor(readonly schema: ZodType<Output>) {}

  transform(_value: unknown): Output {
    throw new Error('not implemented');
  }
}
