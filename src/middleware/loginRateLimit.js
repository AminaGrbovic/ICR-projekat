const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const LIMIT = 5;

function cleanup(now) {
  for (const [key, record] of attempts) {
    if (record.resetAt <= now) attempts.delete(key);
  }
}

export default function loginRateLimit(req, res, next) {
  const now = Date.now();
  cleanup(now);
  const username = typeof req.body?.username === "string"
    ? req.body.username.trim().toLocaleLowerCase("sr-Latn")
    : "";
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const key = `${ip}:${username}`;
  const record = attempts.get(key);
  if (record && record.count >= LIMIT) {
    res.set("Retry-After", String(Math.ceil((record.resetAt - now) / 1000)));
    return res.status(429).json({ message: "Previše neuspjelih pokušaja prijave. Pokušajte ponovo kasnije." });
  }
  res.locals.loginLimitKey = key;
  next();
}

export function recordFailedLogin(req) {
  const key = resKey(req);
  if (!key) return;
  const now = Date.now();
  const record = attempts.get(key) || { count: 0, resetAt: now + WINDOW_MS };
  record.count += 1;
  attempts.set(key, record);
}

export function recordSuccessfulLogin(req) {
  attempts.delete(resKey(req));
}

function resKey(req) {
  if (!req.res?.locals?.loginLimitKey) return null;
  return req.res.locals.loginLimitKey;
}
