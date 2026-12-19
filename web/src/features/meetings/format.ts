// "0 min", "45 min", "1 h", "1 h 05", "2 h 30".
export function formatDurationMinutes(_minutes: number): string {
  throw new Error('not implemented');
}

// Whole seconds, floored: "0:00", "1:05", "1:02:03".
export function formatTurnTime(_seconds: number): string {
  throw new Error('not implemented');
}

// French date and time; the page passes no zone (the browser's).
export function formatMeetingDate(
  _isoString: string,
  _timeZone?: string,
): string {
  throw new Error('not implemented');
}
