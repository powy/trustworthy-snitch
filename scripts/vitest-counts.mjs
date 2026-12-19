// Usage: node scripts/vitest-counts.mjs <vitest-json-report>
// Prints "passed=<n> failed=<n> skipped=<n>" from Vitest's json reporter.
import { readFileSync } from 'node:fs';

const reportPath = process.argv[2];
if (reportPath === undefined) {
  console.error('usage: vitest-counts.mjs <vitest-json-report>');
  process.exit(2);
}

const report = JSON.parse(readFileSync(reportPath, 'utf8'));

function countOf(key) {
  const count = report[key];
  if (!Number.isInteger(count)) {
    throw new Error(`${reportPath}: "${key}" is not a number`);
  }
  return count;
}

const skippedCount = countOf('numPendingTests') + countOf('numTodoTests');
console.log(
  `passed=${countOf('numPassedTests')} failed=${countOf('numFailedTests')} skipped=${skippedCount}`,
);
