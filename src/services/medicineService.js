import Medicine from "../models/Medicine.js";
import errors from "../utils/errors.js";
import ids from "../utils/ids.js";
import shared from "./shared.js";

const { assertDatabaseReady, notFound, validationError } = errors;
const { idFromParam } = ids;
const { createRecord, pick } = shared;

const fields = ["naziv", "cijena"];

async function getAll() {
  assertDatabaseReady();
  return Medicine.find();
}

async function getById(value) {
  assertDatabaseReady();
  const id = idFromParam(value);
  return Number.isNaN(id) ? null : Medicine.findById(id);
}

async function create(data) {
  assertDatabaseReady();
  const fieldErrors = {};
  if (typeof data.naziv !== "string" || data.naziv.trim() === "") {
    fieldErrors.naziv = ["Ovo polje je obavezno."];
  }
  if (!Object.hasOwn(data, "cijena") || data.cijena === null || data.cijena === "" ||
      !Number.isFinite(Number(data.cijena)) || Number(data.cijena) < 0) {
    fieldErrors.cijena = ["Cijena mora biti pozitivan ili nula broj."];
  }
  if (Object.keys(fieldErrors).length) throw validationError(fieldErrors);
  const normalizedName = data.naziv?.trim();
  if (
    normalizedName &&
    await Medicine.exists({ naziv: new RegExp(`^${normalizedName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") })
  ) {
    throw validationError({ naziv: ["Lijek sa tim nazivom već postoji."] });
  }
  const values = pick(data, fields);
  if (Object.hasOwn(values, "cijena")) values.cijena = Number(values.cijena);
  return createRecord(
    Medicine,
    "medicines",
    "lijek_id",
    values
  );
}

async function update(value, data) {
  assertDatabaseReady();
  const id = idFromParam(value);
  const values = pick(data, fields);
  if (Object.hasOwn(values, "cijena")) values.cijena = Number(values.cijena);
  if (Object.hasOwn(values, "naziv") &&
      (typeof values.naziv !== "string" || values.naziv.trim() === "")) {
    throw validationError({ naziv: ["Naziv lijeka ne može biti prazan."] });
  }
  if (Object.hasOwn(values, "cijena") &&
      (!Number.isFinite(Number(values.cijena)) || Number(values.cijena) < 0)) {
    throw validationError({ cijena: ["Cijena mora biti pozitivan ili nula broj."] });
  }
  if (values.naziv) {
    const normalizedName = values.naziv.trim();
    const duplicate = await Medicine.findOne({
      _id: { $ne: id },
      naziv: new RegExp(`^${normalizedName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
    });
    if (duplicate) {
      throw validationError({ naziv: ["Lijek sa tim nazivom već postoji."] });
    }
  }
  const medicine = Number.isNaN(id)
    ? null
    : await Medicine.findByIdAndUpdate(id, values, {
        new: true,
        runValidators: true,
      });
  if (!medicine) {
    throw notFound("Lijek nije pronađen.");
  }
  return medicine;
}

async function remove(value) {
  assertDatabaseReady();
  const id = idFromParam(value);
  const medicine = Number.isNaN(id) ? null : await Medicine.findById(id);
  if (!medicine) {
    throw notFound("Lijek nije pronađen.");
  }
  await medicine.deleteOne();
}

export default { getAll, getById, create, update, remove };
