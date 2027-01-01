import petService from "../services/petService.js";

async function getAll(req, res) {
  res.json(await petService.getAll(req.auth, req.query));
}

async function getById(req, res) {
  res.json(await petService.getById(req.params.id, req.auth));
}

async function create(req, res) {
  res.status(201).json(await petService.create(req.body, req.auth));
}

async function update(req, res) {
  res.json(await petService.update(req.params.id, req.body, req.auth));
}

async function remove(req, res) {
  await petService.remove(req.params.id, req.auth);
  res.json({ message: "Pet deleted successfully" });
}

async function reactivate(req, res) {
  res.json(await petService.reactivate(req.params.id, req.auth));
}

export default { getAll, getById, create, update, remove, reactivate };
