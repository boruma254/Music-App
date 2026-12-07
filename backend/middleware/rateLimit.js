/**
 * Counts attempts per key (an IP address or an email) in a fixed window,
 * in memory. Enough for one server process; a second instance would keep its
 * own counts.
 */
function createAttemptLimiter({ windowMs, max }) {
  const attempts = new Map();

  // Forget windows that have ended so the map doesn't grow forever.
  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of attempts) {
      if (entry.resetAt <= now) {
        attempts.delete(key);
      }
    }
  }, windowMs).unref();

  function current(key) {
    const entry = attempts.get(key);

    if (!entry || entry.resetAt <= Date.now()) {
      attempts.delete(key);
      return null;
    }

    return entry;
  }

  return {
    /** Seconds until the key may try again, or 0 if it isn't blocked. */
    blockedFor(key) {
      const entry = current(key);
      return entry && entry.count >= max
        ? Math.ceil((entry.resetAt - Date.now()) / 1000)
        : 0;
    },

    record(key) {
      const entry = current(key);

      if (entry) {
        entry.count++;
      } else {
        attempts.set(key, { count: 1, resetAt: Date.now() + windowMs });
      }
    },

    reset(key) {
      attempts.delete(key);
    },
  };
}

function tooManyAttempts(res, seconds) {
  res.set("Retry-After", String(seconds));
  res.status(429).json({
    error: `Too many attempts. Try again in ${Math.ceil(seconds / 60)} minutes.`,
    code: "rate_limited",
  });
}

module.exports = { createAttemptLimiter, tooManyAttempts };
