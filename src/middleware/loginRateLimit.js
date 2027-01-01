const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const LIMIT = 5;

function normalizeUsername(value) {
  return typeof value === "string"
    ? value.trim().toLocaleLowerCase("sr-Latn")
    : "";
}

function cleanup(now) {
  for (const [key, record] of attempts) {
    if (record.resetAt <= now) attempts.delete(key);
  }
}

export default function loginRateLimit(req, res, next) {
  const now = Date.now();
  cleanup(now);
  const username = normalizeUsername(req.body?.username);
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  const keys = [`ip:${ip}`, ...(username ? [`user:${username}`] : [])];
  const blocked = keys
    .map((key) => attempts.get(key))
    .filter((record) => record && record.count >= LIMIT)
    .sort((a, b) => b.resetAt - a.resetAt)[0];
  if (blocked) {
    res.set("Retry-After", String(Math.ceil((blocked.resetAt - now) / 1000)));
    return res.status(429).json({ message: "Previše neuspjelih pokušaja prijave. Pokušajte ponovo kasnije." });
  }
  res.locals.loginLimitKeys = keys;
  next();
}

export function recordFailedLogin(req) {
  const keys = req.res?.locals?.loginLimitKeys;
  if (!Array.isArray(keys)) return;
  const now = Date.now();
  for (const key of keys) {
    const record = attempts.get(key) || { count: 0, resetAt: now + WINDOW_MS };
    if (record.resetAt <= now) record.count = 0;
    record.count += 1;
    record.resetAt = record.resetAt > now ? record.resetAt : now + WINDOW_MS;
    attempts.set(key, record);
  }
}

export function recordSuccessfulLogin(req) {
  const keys = req.res?.locals?.loginLimitKeys;
  if (!Array.isArray(keys)) return;
  for (const key of keys) attempts.delete(key);
}
