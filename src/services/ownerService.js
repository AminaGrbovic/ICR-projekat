import bcrypt from "bcryptjs";
import Owner from "../models/Owner.js";
import Pet from "../models/Pet.js";
import errors from "../utils/errors.js";
import ids from "../utils/ids.js";
import shared from "./shared.js";
import usernameService from "./usernameService.js";
import Reservation from "../models/Reservation.js";
import reservationStatuses from "../config/reservationStatuses.js";

const { assertDatabaseReady, notFound } = errors;
const { idFromParam } = ids;
const { pick } = shared;

const fields = [
  "ime",
  "prezime",
  "adresa",
  "tel",
  "email",
  "username",
  "password",
];

async function getAll(filters = {}) {
  assertDatabaseReady();
  const query = {};
  if (filters.status === "active") query.status = 1;
  else if (filters.status === "archived") query.status = 0;
  else if (filters.status === "all") query.status = { $in: [0, 1] };
  else query.status = 1;
  return Owner.find(query);
}

async function findActive(value) {
  const id = idFromParam(value);
  return Number.isNaN(id)
    ? null
    : Owner.findOne({ _id: id, status: 1 });
}

async function getById(value) {
  assertDatabaseReady();
  const owner = await findActive(value);
  if (!owner) {
    throw notFound("Owner not found");
  }
  return owner;
}

async function update(value, data) {
  assertDatabaseReady();
  const owner = await findActive(value);
  if (!owner) {
    throw notFound("Owner not found");
  }

  if (["password", "passwordHash", "hash", "salt", "password_hash"].some((field) => Object.hasOwn(data, field))) {
    throw new errors.AppError(403, "Administrator ne može mijenjati lozinku postojećeg korisnika.");
  }
  const values = pick(data, fields.filter((field) => field !== "password"));
  if (values.email) {
    values.email = values.email.toLowerCase();
  }
  const duplicateErrors = {};
  if (
    values.email !== undefined &&
    (await Owner.exists({
      email: new RegExp(`^${values.email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
      _id: { $ne: owner._id },
    }))
  ) {
    duplicateErrors.email = ["Email adresa je već registrovana."];
  }
  if (
    values.username !== undefined &&
    (await usernameService.findAccountRoles(values.username, { excludeOwnerId: owner._id })).length
  ) {
    duplicateErrors.username = ["Korisničko ime već postoji."];
  }
  if (Object.keys(duplicateErrors).length) {
    throw errors.validationError(duplicateErrors);
  }
  if (values.password !== undefined) {
    values.password = await bcrypt.hash(values.password, 10);
  }

  Object.assign(owner, values);
  await owner.save();
  return owner;
}

async function remove(value) {
  assertDatabaseReady();
  const owner = await findActive(value);
  if (!owner) {
    throw notFound("Owner not found");
  }
  const pets = await Pet.find({ vlasnik_id: owner.vlasnik_id, status: 1 }).select("_id");
  if (pets.length) {
    throw new errors.AppError(409, "Vlasnik ne može biti arhiviran dok ima aktivne ljubimce.");
  }
  if (await Reservation.exists({
    vlasnik_id: owner.vlasnik_id,
    status: { $in: [reservationStatuses.PENDING, reservationStatuses.CONFIRMED] },
  })) {
    throw new errors.AppError(409, "Vlasnik ne može biti arhiviran dok ima neriješene termine.");
  }
  owner.status = 0;
  await owner.save();
}

async function reactivate(value) {
  assertDatabaseReady();
  const id = idFromParam(value);
  const owner = await Owner.findOne({ _id: id, status: 0 });
  if (!owner) throw notFound("Arhivirani vlasnik nije pronađen.");
  owner.status = 1;
  await owner.save();
  return owner;
}

export default { getAll, getById, update, remove, reactivate };
