import Owner from "../models/Owner.js";
import Pet from "../models/Pet.js";
import errors from "../utils/errors.js";
import ids from "../utils/ids.js";
import shared from "./shared.js";
import Reservation from "../models/Reservation.js";
import petCategories from "../config/petCategories.js";

const { assertDatabaseReady, AppError, notFound } = errors;
const { idFromParam } = ids;
const { createRecord, pick } = shared;


function validatePetValues(values, isCreate, existingPet = null) {
  const requiredStrings = isCreate
    ? ["ime", "vrsta", "pol", "datum_rodjenja"]
    : [];

  const fieldErrors = {};

  for (const field of requiredStrings) {
    if (
      typeof values[field] !== "string" ||
      values[field].trim() === ""
    ) {
      fieldErrors[field] = ["Ovo polje je obavezno."];
    }
  }

  if (
    values.ime !== undefined &&
    (typeof values.ime !== "string" || values.ime.trim() === "")
  ) {
    fieldErrors.ime = ["Ime ljubimca ne može biti prazno."];
  }

  if (
    values.vrsta !== undefined &&
    (typeof values.vrsta !== "string" || values.vrsta.trim() === "")
  ) {
    fieldErrors.vrsta = ["Vrsta ne može biti prazna."];
  }

  const species = values.vrsta || existingPet?.vrsta;
  const category = values.kategorija === undefined
    ? existingPet?.kategorija
    : values.kategorija;
  if (isCreate || (existingPet && !existingPet.kategorija && Object.hasOwn(values, "kategorija"))) {
    if (typeof category !== "string" || !petCategories.VALUES.includes(category.trim())) {
      fieldErrors.kategorija = ["Kategorija životinje je obavezna."];
    }
  }
  if (typeof category === "string" && category.trim()) {
    if (!petCategories.VALUES.includes(category.trim())) {
      fieldErrors.kategorija = ["Odaberite jednu od ponuđenih kategorija životinja."];
    } else if (petCategories.hasKnownSpeciesMismatch(species, category.trim())) {
      fieldErrors.kategorija = ["Izabrana vrsta i kategorija nisu usklađene."];
    } else {
      values.kategorija = category.trim();
    }
  }

  // Posebna validacija težine
  if (isCreate || Object.hasOwn(values, "tezina")) {
    const weight = values.tezina;

    if (
      weight === undefined ||
      weight === null ||
      weight === ""
    ) {
      fieldErrors.tezina = ["Ovo polje je obavezno."];
    } else if (
      typeof weight !== "number" ||
      !Number.isFinite(weight) ||
      weight < 0.01
    ) {
      fieldErrors.tezina = [
        "Težina mora biti ispravan broj od najmanje 0.01 kg.",
      ];
    }
  }

  // Validacija datuma rođenja
  if (
    values.datum_rodjenja !== undefined &&
    values.datum_rodjenja !== null &&
    values.datum_rodjenja !== ""
  ) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(values.datum_rodjenja)) {
      fieldErrors.datum_rodjenja = [
        "Datum rođenja mora biti u formatu YYYY-MM-DD.",
      ];
    } else {
      const today = new Date();

      const todayValue =
        `${today.getFullYear()}-` +
        `${String(today.getMonth() + 1).padStart(2, "0")}-` +
        `${String(today.getDate()).padStart(2, "0")}`;

      if (values.datum_rodjenja > todayValue) {
        fieldErrors.datum_rodjenja = [
          "Datum rođenja ne može biti u budućnosti.",
        ];
      }
    }
  }

  if (Object.keys(fieldErrors).length) {
    throw errors.validationError(fieldErrors);
  }
}


const fields = [
  "ime",
  "vrsta",
  "rasa",
  "pol",
  "datum_rodjenja",
  "tezina",
  "vlasnik_id",
  "kategorija",
];

function withDerivedCategory(pet) {
  if (!pet) return pet;
  const value = typeof pet.toObject === "function" ? pet.toObject() : { ...pet };
  if (!value.kategorija) value.kategorija = petCategories.infer(value.vrsta) || null;
  return value;
}

async function getAll(auth) {
  assertDatabaseReady();
  const query = { status: 1 };
  if (auth.role !== "admin") {
    query.vlasnik_id = auth.user.vlasnik_id;
  }
  const pets = await Pet.find(query);
  return pets.map(withDerivedCategory);
}

async function findActive(value) {
  const id = idFromParam(value);
  return Number.isNaN(id) ? null : Pet.findOne({ _id: id, status: 1 });
}

function checkOwnership(pet, auth) {
  if (auth.role !== "admin" && pet.vlasnik_id !== auth.user.vlasnik_id) {
    throw new AppError(403, "Forbidden");
  }
}

async function getById(value, auth) {
  assertDatabaseReady();
  const pet = await findActive(value);
  if (!pet) {
    throw notFound("Pet not found");
  }
  checkOwnership(pet, auth);
  return withDerivedCategory(pet);
}

async function update(value, data, auth) {
  assertDatabaseReady();
  const pet = await findActive(value);
  if (!pet) {
    throw notFound("Pet not found");
  }
  checkOwnership(pet, auth);
  const values = pick(data, fields);
  validatePetValues(values, false, pet);
  if (auth.role !== "admin") {
    delete values.vlasnik_id;
  }
  Object.assign(pet, values);
  await pet.save();
  return withDerivedCategory(pet);
}

async function remove(value, auth) {
  assertDatabaseReady();
  const pet = await findActive(value);
  if (!pet) {
    throw notFound("Pet not found");
  }
  checkOwnership(pet, auth);
  if (await Reservation.exists({ ljubimac_id: pet.ljubimac_id })) {
    throw new AppError(409, "Ljubimac ne može biti obrisan jer ima rezervacije.");
  }
  pet.status = 0;
  await pet.save();
}

async function create(data, auth) {
  assertDatabaseReady();
  const values = pick(data, fields);
  validatePetValues(values, true);
  if (auth.role === "admin") {
    const ownerId = Number(values.vlasnik_id);
    if (!values.vlasnik_id) {
      throw new AppError(422, "vlasnik_id is required for admin");
    }
    const owner = Number.isSafeInteger(ownerId)
      ? await Owner.findOne({ _id: ownerId, status: 1 })
      : null;
    if (!owner) {
      throw new AppError(422, "Izabrani vlasnik nije aktivan.");
    }
    values.vlasnik_id = owner.vlasnik_id;
  } else {
    values.vlasnik_id = auth.user.vlasnik_id;
  }
  const pet = await createRecord(Pet, "pets", "ljubimac_id", {
    ...values,
    status: 1,
  });
  return withDerivedCategory(pet);
}

export default { getAll, getById, update, remove, create };
