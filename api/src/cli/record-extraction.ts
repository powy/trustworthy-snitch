import type { Database } from '../core/database/database.js';
import type {
  Extractor,
  TokenUsage,
} from '../features/extraction/extractor.js';

export const RECORDED_RESULTS_FOLDER = 'extractions';

export type RecordedExtraction = Readonly<{
  fileName: string;
  actionCount: number;
  decisionCount: number;
  usage: TokenUsage | null;
}>;

// The file name of a meeting's recorded result, or null when the source id
// cannot be a plain file name in one folder.
export function recordedResultFileNameOf(
  _meetingSourceId: string,
): string | null {
  throw new Error('not implemented');
}

// The one line the command prints on success.
export function describeRecordedExtraction(
  _recorded: RecordedExtraction,
): string {
  throw new Error('not implemented');
}

// Records the extraction of one loaded meeting into extractionsDirectory.
export async function recordExtraction(
  _input: Readonly<{
    db: Database;
    extractor: Extractor;
    meetingSourceId: string;
    extractionsDirectory: string;
  }>,
): Promise<RecordedExtraction> {
  throw new Error('not implemented');
}
