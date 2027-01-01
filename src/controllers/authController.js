import authService from "../services/authService.js";
import { recordFailedLogin, recordSuccessfulLogin } from "../middleware/loginRateLimit.js";
import audit from "../utils/audit.js";
import { recordRegistrationAttempt } from "../middleware/registrationRateLimit.js";

async function registerOwner(req, res) {
  recordRegistrationAttempt(req);
  const result = await authService.registerOwner(req.body);
  audit("account_created", { role: "owner", userId: result.owner.vlasnik_id, recordId: result.owner.vlasnik_id, outcome: "success" });
  res.status(201).json(result);
}

async function login(req, res) {
  const result = await authService.login(req.body);
  if (!result) {
    recordFailedLogin(req);
    audit("login_failed", { outcome: "rejected" });
    return res.status(401).json({ message: "Korisničko ime ili lozinka nisu ispravni." });
  }
  recordSuccessfulLogin(req);
  audit("login_success", { role: result.role, outcome: "success" });
  return res.status(200).json(result);
}

async function changePassword(req, res) {
  await authService.changePassword(req.auth.user.vlasnik_id, req.body);
  audit("password_change", { role: "owner", userId: req.auth.user.vlasnik_id, outcome: "success" });
  res.json({ message: "Lozinka je uspešno promenjena. Prijavite se ponovo." });
}

async function logout(req, res) {
  const match = /^Bearer\s+(.+)$/i.exec(req.get("authorization") || "");
  if (match) {
    const { createHash } = await import("node:crypto");
    const claims = await import("../utils/jwt.js").then(({ default: jwt }) => {
      try { return jwt.verifyToken(match[1]); } catch { return null; }
    });
    if (claims?.exp) {
      const RevokedToken = (await import("../models/RevokedToken.js")).default;
      await RevokedToken.findOneAndUpdate(
        { tokenHash: createHash("sha256").update(match[1]).digest("hex") },
        { $set: {
          tokenHash: createHash("sha256").update(match[1]).digest("hex"),
          expiresAt: new Date(claims.exp * 1000),
        } },
        { upsert: true, setDefaultsOnInsert: true }
      );
      audit("logout", { role: req.auth.role, userId: req.auth.user.admin_id ?? req.auth.user.vlasnik_id ?? req.auth.user.veterinar_id, outcome: "success" });
    }
  }
  res.json({ message: "Odjava je uspješno potvrđena." });
}

export default { registerOwner, login, changePassword, logout };
