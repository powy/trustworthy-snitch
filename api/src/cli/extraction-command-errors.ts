export class MeetingNotFoundError extends Error {
  constructor() {
    super(
      'No meeting has this source id: load the data first (pnpm seed:sample or pnpm seed:data).',
    );
    this.name = 'MeetingNotFoundError';
  }
}

// The message is the report the command prints: the file name and one line
// per problem, never an item text.
export class RecordedResultMismatchError extends Error {
  constructor(fileName: string, problemDescriptions: readonly string[]) {
    super(
      [
        `${fileName} does not match the turns of its meeting:`,
        ...problemDescriptions,
        'An extraction would drop these items.',
      ].join('\n'),
    );
    this.name = 'RecordedResultMismatchError';
  }
}
