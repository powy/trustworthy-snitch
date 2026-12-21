const MINUTES_PER_HOUR = 60;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;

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

// Whole seconds, floored: "0:00", "1:05", "1:02:03".
export function formatTurnTime(seconds: number): string {
  const wholeSeconds = Math.floor(seconds);
  const hours = Math.floor(wholeSeconds / SECONDS_PER_HOUR);
  const minutes = Math.floor(
    (wholeSeconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE,
  );
  const remainingSeconds = String(wholeSeconds % SECONDS_PER_MINUTE).padStart(
    2,
    '0',
  );
  if (hours === 0) {
    return `${minutes}:${remainingSeconds}`;
  }
  return `${hours}:${String(minutes).padStart(2, '0')}:${remainingSeconds}`;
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
