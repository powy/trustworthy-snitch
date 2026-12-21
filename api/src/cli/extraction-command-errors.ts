import type { ExtractorFailureCode } from '../features/extraction/extractor.js';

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

export class UnusableSourceIdError extends Error {
  constructor() {
    super(
      'This source id cannot be a file name: no recorded result can be written for it.',
    );
    this.name = 'UnusableSourceIdError';
  }
}

// The file name is the source id + .json, as RecordedResultMismatchError
// prints it: never a path.
export class RecordedResultExistsError extends Error {
  constructor(fileName: string) {
    super(
      `${fileName} already exists in DATA_DIR/extractions: remove it first to record it again.`,
    );
    this.name = 'RecordedResultExistsError';
  }
}

export class InvalidModelOutputError extends Error {
  constructor() {
    super(
      "The model's answer does not match the output format: no file was written.",
    );
    this.name = 'InvalidModelOutputError';
  }
}

export class ExtractionRecordFailedError extends Error {
  constructor(readonly code: ExtractorFailureCode) {
    super(`The extraction failed with code ${code}: no file was written.`);
    this.name = 'ExtractionRecordFailedError';
  }
}

export class LlmNotConfiguredError extends Error {
  constructor() {
    super(
      'extraction:record calls a model: run it as EXTRACTOR=llm pnpm --silent extraction:record <meeting source id>, with LLM_PROVIDER, LLM_MODEL and LLM_API_KEY in .env. Do not leave EXTRACTOR=llm in .env: the application would call the model too.',
    );
    this.name = 'LlmNotConfiguredError';
  }
}
