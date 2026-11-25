import Vet from "../models/Vet.js";
import errors from "../utils/errors.js";
import ids from "../utils/ids.js";
import shared from "./shared.js";

const { assertDatabaseReady, notFound, validationError } = errors;
const { idFromParam } = ids;
const { createRecord, pick } = shared;

const fields = ["ime", "prezime", "specijalizacija", "kontakt"];

async function getAll() {
  assertDatabaseReady();
  return Vet.find({ status: 1 });
}

async function findActive(value) {
  const id = idFromParam(value);
  return Number.isNaN(id) ? null : Vet.findOne({ _id: id, status: 1 });
}

async function getById(value) {
  assertDatabaseReady();
  const vet = await findActive(value);
  if (!vet) {
    throw notFound("Vet not found");
  }
  return vet;
}

async function create(data) {
  assertDatabaseReady();
  const fieldErrors = {};
  for (const field of ["ime", "prezime", "specijalizacija", "kontakt"]) {
    if (typeof data[field] !== "string" || data[field].trim() === "") {
      fieldErrors[field] = ["Ovo polje je obavezno."];
    }
  }
  if (Object.keys(fieldErrors).length) throw validationError(fieldErrors);
  return createRecord(Vet, "vets", "veterinar_id", {
    ...pick(data, fields),
    status: 1,
  });
}

async function update(value, data) {
  assertDatabaseReady();
  const vet = await findActive(value);
  if (!vet) {
    throw notFound("Vet not found");
  }
  const values = pick(data, fields);
  const fieldErrors = {};
  for (const [field, value] of Object.entries(values)) {
    if (typeof value !== "string" || value.trim() === "") {
      fieldErrors[field] = ["Ovo polje ne može biti prazno."];
    }
  }
  if (Object.keys(fieldErrors).length) throw validationError(fieldErrors);
  Object.assign(vet, values);
  await vet.save();
  return vet;
}

async function remove(value) {
  assertDatabaseReady();
  const vet = await findActive(value);
  if (!vet) {
    throw notFound("Vet not found");
  }
  vet.status = 0;
  await vet.save();
}

async function countActive() {
  assertDatabaseReady();
  return Vet.countDocuments({ status: 1 });
}

export default { getAll, getById, create, update, remove, countActive };
