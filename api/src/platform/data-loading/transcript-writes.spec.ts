import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const SOURCE_ROOT = join(import.meta.dirname, '..', '..');
const DATA_LOADING_FOLDER = ['platform', 'data-loading'].join(sep) + sep;

const WRITE_PATTERNS: readonly RegExp[] = [
  /\.\s*insert\(\s*(?:schema\.)?transcriptTurns\b/,
  /\.\s*update\(\s*(?:schema\.)?transcriptTurns\b/,
  /\.\s*delete\(\s*(?:schema\.)?transcriptTurns\b/,
  /insert\s+into\s+"?transcript_turns"?/i,
  /update\s+"?transcript_turns"?/i,
  /delete\s+from\s+"?transcript_turns"?/i,
];

function sourceFilesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      return sourceFilesUnder(path);
    }
    const isSource =
      entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts');
    return isSource ? [path] : [];
  });
}

describe('writes to transcript_turns', () => {
  it('MEET-R14: only the data loading writes transcript turns', () => {
    const writers = sourceFilesUnder(SOURCE_ROOT)
      .filter((path) => {
        const content = readFileSync(path, 'utf8');
        return WRITE_PATTERNS.some((pattern) => pattern.test(content));
      })
      .map((path) => relative(SOURCE_ROOT, path));

    expect(writers.length).toBeGreaterThan(0);
    expect(
      writers.filter((path) => !path.startsWith(DATA_LOADING_FOLDER)),
    ).toEqual([]);
  });
});
