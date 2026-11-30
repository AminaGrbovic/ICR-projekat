import authService from "../services/authService.js";
import { recordFailedLogin, recordSuccessfulLogin } from "../middleware/loginRateLimit.js";
import audit from "../utils/audit.js";

async function registerOwner(req, res) {
  res.status(201).json(await authService.registerOwner(req.body));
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

export default { registerOwner, login, changePassword };
