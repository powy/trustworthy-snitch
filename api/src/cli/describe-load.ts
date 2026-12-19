import type { LoadSummary } from '../platform/data-loading/load-data.js';

// Counts and the source only, never a name or an email.
export function describeLoad(summary: LoadSummary): string {
  return `Loaded the ${summary.source} data: ${summary.organizationCount} organizations, ${summary.userCount} users.`;
}
