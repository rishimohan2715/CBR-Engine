/**
 * Simple in-memory sliding-window rate limiter for API routes.
 * No external dependencies — suitable for single-instance deployments.
 * For multi-instance deployments, replace with Upstash Redis or similar.
 */

interface WindowEntry {
  timestamps: number[];
}

const windows = new Map<string, WindowEntry>();

const WINDOW_MS = 60_000;
const SWEEP_INTERVAL_MS = 5 * 60_000;

let lastSweep = Date.now();

function sweep() {
  const now = Date.now();
  if (now - lastSweep < SWEEP_INTERVAL_MS) return;
  lastSweep = now;
  const cutoff = now - WINDOW_MS;
  for (const [key, entry] of windows) {
    entry.timestamps = entry.timestamps.filter((t) => t > cutoff);
    if (entry.timestamps.length === 0) windows.delete(key);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number | null;
}

export function checkRateLimit(
  key: string,
  maxPerMinute: number
): RateLimitResult {
  sweep();
  const now = Date.now();
  const cutoff = now - WINDOW_MS;

  let entry = windows.get(key);
  if (!entry) {
    entry = { timestamps: [] };
    windows.set(key, entry);
  }

  entry.timestamps = entry.timestamps.filter((t) => t > cutoff);

  if (entry.timestamps.length >= maxPerMinute) {
    const oldest = entry.timestamps[0]!;
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs: oldest + WINDOW_MS - now,
    };
  }

  entry.timestamps.push(now);
  return {
    allowed: true,
    remaining: maxPerMinute - entry.timestamps.length,
    retryAfterMs: null,
  };
}
