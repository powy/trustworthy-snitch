import { z } from 'zod';

export class CommandUsageError extends Error {
  constructor(usage: string) {
    super(`Usage: ${usage}`);
    this.name = 'CommandUsageError';
  }
}

const MAX_ARGUMENT_LENGTH = 500;

const singleArgumentSchema = z.tuple([
  z
    .string()
    .min(1)
    .max(MAX_ARGUMENT_LENGTH)
    .refine((argument) => !argument.includes('\u0000')),
]);

// Exactly one argument, 1 to 500 characters, no NUL character.
export function parseSingleArgument(
  args: readonly string[],
  usage: string,
): string {
  const parsed = singleArgumentSchema.safeParse(args);
  if (!parsed.success) {
    throw new CommandUsageError(usage);
  }
  return parsed.data[0];
}
