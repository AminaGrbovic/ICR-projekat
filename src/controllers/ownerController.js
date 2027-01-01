import authService from "../services/authService.js";
import ownerService from "../services/ownerService.js";

async function create(req, res) {
  res.status(201).json(await authService.createOwner(req.body));
}

async function getAll(req, res) {
  res.json(await ownerService.getAll(req.query));
}

async function getMe(req, res) {
  res.json(await ownerService.getById(req.auth.user.vlasnik_id));
}

async function updateMe(req, res) {
  res.json(await ownerService.update(req.auth.user.vlasnik_id, req.body));
}

async function getById(req, res) {
  res.json(await ownerService.getById(req.params.id));
}

async function update(req, res) {
  res.json(await ownerService.update(req.params.id, req.body));
}

async function remove(req, res) {
  await ownerService.remove(req.params.id);
  res.json({ message: "Owner deleted successfully" });
}

async function reactivate(req, res) {
  res.json(await ownerService.reactivate(req.params.id));
}

export default { create, getAll, getMe, updateMe, getById, update, remove, reactivate };
