import reservationService from "../services/reservationService.js";
import notificationService from "../services/notificationService.js";
import audit from "../utils/audit.js";

async function getAll(req, res) {
  res.json(await reservationService.getAll(req.auth));
}

async function create(req, res) {
  const reservation = await reservationService.create(req.body, req.auth);
  await notificationService.onReservationCreated(reservation, req.auth);
  audit("reservation_created", { role: req.auth.role, userId: req.auth.user.vlasnik_id ?? req.auth.user.admin_id, recordId: reservation.rezervacija_id, outcome: "success" });
  res.status(201).json(reservation);
}

async function remove(req, res) {
  const reservation = await reservationService.remove(req.params.id, req.auth);
  await notificationService.onReservationStatusChanged(reservation, "CANCELLED", req.auth);
  audit("reservation_cancelled", { role: req.auth.role, userId: req.auth.user.vlasnik_id ?? req.auth.user.admin_id, recordId: reservation.rezervacija_id, outcome: "success" });
  res.json({ message: "Termin je otkazan i ostaje evidentiran u istoriji." });
}

async function changeStatus(req, res) {
  const reservation = await reservationService.changeStatus(req.params.id, req.body.status, req.auth);
  await notificationService.onReservationStatusChanged(reservation, req.body.status, req.auth);
  res.json(reservation);
}

async function availability(req, res) {
  const vetId = Number(req.query.veterinar_id);
  const date = typeof req.query.datum === "string" ? req.query.datum : "";
  res.json(await reservationService.availability(vetId, date, req.auth));
}

export default { getAll, create, remove, changeStatus, availability };
