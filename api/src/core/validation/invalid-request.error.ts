import type { ZodError } from 'zod';

export class InvalidRequestError extends Error {
  constructor(readonly issues: ZodError['issues']) {
    super('invalid request');
    this.name = 'InvalidRequestError';
  }
}
