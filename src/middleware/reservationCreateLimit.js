import reservationConfig from "../config/reservation.js";

const attempts = new Map();

export default function reservationCreateLimit(req, res, next) {
  if (req.auth?.role !== "owner") return next();
  const now = Date.now();
  const ownerId = req.auth.user?.vlasnik_id;
  const key = `owner:${ownerId}`;
  const record = attempts.get(key);
  if (record && record.resetAt <= now) attempts.delete(key);
  const current = attempts.get(key) || { count: 0, resetAt: now + reservationConfig.ownerCreateWindowMs };
  if (current.count >= reservationConfig.ownerCreateLimit) {
    res.set("Retry-After", String(Math.ceil((current.resetAt - now) / 1000)));
    return res.status(429).json({ message: "Previše zahtjeva za kreiranje termina u kratkom periodu. Pokušajte ponovo kasnije." });
  }
  current.count += 1;
  attempts.set(key, current);
  next();
}
