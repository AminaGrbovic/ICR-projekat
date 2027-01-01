const attempts = new Map();
const WINDOW_MS = 60 * 60 * 1000;
const LIMIT = 5;

function cleanup(now) {
  for (const [key, record] of attempts) {
    if (record.resetAt <= now) attempts.delete(key);
  }
}

export default function registrationRateLimit(req, res, next) {
  const now = Date.now();
  cleanup(now);
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  const key = `registration:${ip}`;
  const record = attempts.get(key);
  if (record && record.count >= LIMIT) {
    res.set("Retry-After", String(Math.ceil((record.resetAt - now) / 1000)));
    return res.status(429).json({
      message: "Dostigli ste ograničenje broja registracija. Pokušajte ponovo kasnije.",
    });
  }
  res.locals.registrationLimitKey = key;
  next();
}

export function recordRegistrationAttempt(req) {
  const key = req.res?.locals?.registrationLimitKey;
  if (!key) return;
  const now = Date.now();
  const record = attempts.get(key) || { count: 0, resetAt: now + WINDOW_MS };
  if (record.resetAt <= now) {
    record.count = 0;
    record.resetAt = now + WINDOW_MS;
  }
  record.count += 1;
  attempts.set(key, record);
}
