const MINUTES_PER_HOUR = 60;

// "0 min", "45 min", "1 h", "1 h 05", "2 h 30".
export function formatDurationMinutes(minutes: number): string {
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const remainingMinutes = minutes % MINUTES_PER_HOUR;
  if (hours === 0) {
    return `${remainingMinutes} min`;
  }
  if (remainingMinutes === 0) {
    return `${hours} h`;
  }
  return `${hours} h ${String(remainingMinutes).padStart(2, '0')}`;
}

// French date and time; the page passes no zone (the browser's).
export function formatMeetingDate(
  isoString: string,
  timeZone?: string,
): string {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(isoString));
}
