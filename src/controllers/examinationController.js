import examinationService from "../services/examinationService.js";
import notificationService from "../services/notificationService.js";

async function create(req, res) {
  const examination = await examinationService.create(req.body, req.auth);
  await notificationService.onExaminationCreated(examination);
  res.status(201).json(examination);
}

async function getAll(req, res) {
  res.json(await examinationService.getAll(req.auth, req.query));
}

async function getById(req, res) {
  res.json(await examinationService.getById(req.params.id, req.auth));
}

async function getPetHistory(req, res) {
  res.json(await examinationService.getPetHistory(req.params.id, req.auth, req.query));
}

async function getMedicines(req, res) {
  res.json(await examinationService.getMedicines(req.auth));
}

export default { create, getAll, getById, getPetHistory, getMedicines };
