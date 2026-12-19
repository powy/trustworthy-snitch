export type ProblemCode = 'invalid_request' | 'not_found' | 'internal_error';

export type ProblemDetails = {
  type: string;
  title: string;
  status: number;
  code: ProblemCode;
  detail?: string;
  errors?: { path: string; message: string }[];
};

export class ProblemError extends Error {
  constructor(
    readonly code: ProblemCode,
    readonly status: number,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'ProblemError';
  }
}

export function toProblemDetails(_exception: unknown): ProblemDetails {
  throw new Error('not implemented');
}
