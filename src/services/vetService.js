import Vet from "../models/Vet.js";
import errors from "../utils/errors.js";
import ids from "../utils/ids.js";
import shared from "./shared.js";
import Reservation from "../models/Reservation.js";
import petCategories from "../config/petCategories.js";
import reservationStatuses from "../config/reservationStatuses.js";

const { assertDatabaseReady, AppError, notFound, validationError } = errors;
const { idFromParam } = ids;
const { createRecord, pick } = shared;

const fields = ["ime", "prezime", "specijalizacija", "kontakt"];
const allowedSpecializations = petCategories.VALUES;

async function getAll(filters = {}) {
  assertDatabaseReady();
  const query = {};
  if (filters.status === "active") query.status = 1;
  else if (filters.status === "archived") query.status = 0;
  else if (filters.status === "all") query.status = { $in: [0, 1] };
  else query.status = 1;
  return Vet.find(query);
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
    if (!allowedSpecializations.includes(String(data.specijalizacija).trim())) {
      fieldErrors.specijalizacija = ["Odaberite jednu od ponuđenih specijalizacija."];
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
    if (Object.hasOwn(values, "specijalizacija")
        && values.specijalizacija !== vet.specijalizacija
        && !allowedSpecializations.includes(String(values.specijalizacija).trim())) {
      fieldErrors.specijalizacija = ["Odaberite jednu od ponuđenih specijalizacija."];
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
  if (await Reservation.exists({
    veterinar_id: vet.veterinar_id,
    status: { $in: [reservationStatuses.PENDING, reservationStatuses.CONFIRMED] },
  })) {
    throw new AppError(409, "Veterinar ne može biti arhiviran dok ima aktivne ili neriješene termine.");
  }
  vet.status = 0;
  await vet.save();
}

async function countActive() {
  assertDatabaseReady();
  return Vet.countDocuments({ status: 1 });
}

async function reactivate(value) {
  assertDatabaseReady();
  const id = idFromParam(value);
  const vet = await Vet.findOne({ _id: id, status: 0 });
  if (!vet) throw notFound("Arhivirani veterinar nije pronađen.");
  vet.status = 1;
  await vet.save();
  return vet;
}

export default { getAll, getById, create, update, remove, countActive, reactivate };
