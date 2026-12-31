import vetAccountService from "../services/vetAccountService.js";
import audit from "../utils/audit.js";

async function getMe(req, res) {
  res.json(await vetAccountService.getMe(req.auth));
}

async function getReservations(req, res) {
  res.json(await vetAccountService.getReservations(req.auth));
}

async function getReservation(req, res) {
  res.json(await vetAccountService.getReservation(req.params.id, req.auth));
}

async function changePassword(req, res) {
  await vetAccountService.changePassword(req.auth, req.body);
  audit("password_change", {
    role: "vet",
    userId: req.auth.user.veterinar_id,
    outcome: "success",
  });
  res.json({
    message: "Lozinka je uspješno promijenjena. Iz sigurnosnih razloga, prijavite se ponovo.",
  });
}

export default { getMe, getReservations, getReservation, changePassword };
