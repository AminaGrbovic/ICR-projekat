import vetService from "../services/vetService.js";
import vetAccountService from "../services/vetAccountService.js";

async function getAll(req, res) {
  res.json(await vetService.getAll(req.query));
}

async function getById(req, res) {
  res.json(await vetService.getById(req.params.id));
}

async function create(req, res) {
  res.status(201).json(await vetService.create(req.body));
}

async function update(req, res) {
  res.json(await vetService.update(req.params.id, req.body));
}

async function remove(req, res) {
  await vetService.remove(req.params.id);
  res.json({ message: "Vet deleted successfully" });
}

async function reactivate(req, res) {
  res.json(await vetService.reactivate(req.params.id));
}

async function count(req, res) {
  res.json({ count: await vetService.countActive() });
}

async function getAccount(req, res) {
  res.json(await vetAccountService.getAccount(req.params.id));
}

async function createAccount(req, res) {
  res.status(201).json(await vetAccountService.createAccount(req.params.id, req.body));
}

export default { getAll, getById, create, update, remove, reactivate, count, getAccount, createAccount };
