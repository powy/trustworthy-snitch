export class CommandUsageError extends Error {
  constructor(usage: string) {
    super(`Usage: ${usage}`);
    this.name = 'CommandUsageError';
  }
}

// Exactly one argument, 1 to 500 characters, no NUL character.
export function parseSingleArgument(
  args: readonly string[],
  usage: string,
): string {
  throw new Error('not implemented');
}
