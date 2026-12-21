// Usage: node scripts/playwright-counts.mjs <playwright-json-report>
// Prints "passed=<n> failed=<n> skipped=<n>" from Playwright's json reporter.
import { readFileSync } from 'node:fs';

const reportPath = process.argv[2];
if (reportPath === undefined) {
  console.error('usage: playwright-counts.mjs <playwright-json-report>');
  process.exit(2);
}

const { stats } = JSON.parse(readFileSync(reportPath, 'utf8'));

function countOf(key) {
  const count = stats?.[key];
  if (!Number.isInteger(count)) {
    throw new Error(`${reportPath}: "stats.${key}" is not a number`);
  }
  return count;
}

const failedCount = countOf('unexpected') + countOf('flaky');
console.log(
  `passed=${countOf('expected')} failed=${failedCount} skipped=${countOf('skipped')}`,
);
