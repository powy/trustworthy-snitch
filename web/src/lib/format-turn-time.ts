const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;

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
