/**
 * Server-clock-synced countdown helpers.
 * Always compute remaining time against `serverNow + (Date.now() - syncedAtClientMs)`
 * so refreshing or changing the device clock cannot reset the 24-hour reservation timer.
 */
export const RESERVATION_REMINDER_WINDOW_MS = 2 * 60 * 60 * 1000; // 2 hours
export const RESERVATION_URGENT_WINDOW_MS = 60 * 60 * 1000; // 1 hour

export function getEffectiveServerNow(serverOffsetMs: number): number {
  return Date.now() + serverOffsetMs;
}

export function formatCountdown(remainingMs: number): string {
  if (!Number.isFinite(remainingMs)) return '00h 00m 00s';
  const safe = Math.max(0, Math.floor(remainingMs / 1000));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}
