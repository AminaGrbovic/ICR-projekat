import bcrypt from "bcryptjs";
import Owner from "../models/Owner.js";
import Pet from "../models/Pet.js";
import errors from "../utils/errors.js";
import ids from "../utils/ids.js";
import shared from "./shared.js";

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

async function getAll() {
  assertDatabaseReady();
  return Owner.find({ status: 1 });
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
  for (const field of ["email", "username"]) {
    if (
      values[field] !== undefined &&
      (await Owner.exists(
        field === "email"
          ? {
              email: new RegExp(`^${values.email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
              _id: { $ne: owner._id },
            }
          : { [field]: values[field], _id: { $ne: owner._id } }
      ))
    ) {
      duplicateErrors[field] = [
        field === "email"
          ? "Email adresa je već registrovana."
          : "Korisničko ime već postoji.",
      ];
    }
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
    throw new errors.AppError(409, "Vlasnik ne može biti obrisan jer ima povezane ljubimce.");
  }
  owner.status = 0;
  await owner.save();
}

export default { getAll, getById, update, remove };
