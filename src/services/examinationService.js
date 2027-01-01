import database from "../config/database.js";
import Counter from "../models/Counter.js";
import Examination from "../models/Examination.js";
import Medicine from "../models/Medicine.js";
import Owner from "../models/Owner.js";
import Pet from "../models/Pet.js";
import Reservation from "../models/Reservation.js";
import Vet from "../models/Vet.js";
import reservationConfig from "../config/reservation.js";
import reservationStatuses from "../config/reservationStatuses.js";
import errors from "../utils/errors.js";
import ids from "../utils/ids.js";
import validator from "../validators/examination.js";

const { mongoose } = database;
const { AppError, assertDatabaseReady, notFound } = errors;
const { idFromParam } = ids;

let indexesReady;

function invalidData(details) {
  return new AppError(422, "Podaci medicinskog pregleda nisu ispravni.", details);
}

function ensureIndexes() {
  if (!indexesReady) {
    indexesReady = Examination.createIndexes().catch((error) => {
      indexesReady = undefined;
      throw error;
    });
  }
  return indexesReady;
}

function sessionQuery(query, session) {
  return query && typeof query.session === "function" ? query.session(session) : query;
}

function selectQuery(query, fields) {
  return query && typeof query.select === "function" ? query.select(fields) : query;
}

function sortQuery(query, fields) {
  return query && typeof query.sort === "function" ? query.sort(fields) : query;
}

function vetIdFromAuth(auth) {
  if (auth?.role !== "vet" || auth.user?.status !== 1
      || !Number.isSafeInteger(auth.user.veterinar_id)) {
    throw new AppError(403, "Nemate dozvolu za ovu radnju.");
  }
  return auth.user.veterinar_id;
}

function recordStatus(reservation) {
  return reservation.status || reservationStatuses.CONFIRMED;
}

function normalizeOptional(value) {
  return value === undefined || value === null || value === "" ? undefined : value;
}

function dateBound(value, endOfDay = false) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return null;
  }
  if (endOfDay) date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

function idFilter(value, field, optional = true) {
  if (value === undefined || value === null || value === "") {
    if (optional) return undefined;
    throw invalidData({ [field]: ["Unesite ispravan identifikator."] });
  }
  const id = idFromParam(value);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw invalidData({ [field]: ["Unesite ispravan identifikator."] });
  }
  return id;
}

function makeDateFilter(query, filters) {
  const start = filters.od === undefined ? undefined : dateBound(filters.od);
  const end = filters.do === undefined ? undefined : dateBound(filters.do, true);
  if ((filters.od !== undefined && !start) || (filters.do !== undefined && !end)) {
    throw invalidData({ datum_pregleda: ["Datumi moraju biti u ispravnom formatu YYYY-MM-DD."] });
  }
  if (start && end && start >= end) {
    throw invalidData({ datum_pregleda: ["Početni datum ne može biti poslije završnog datuma."] });
  }
  if (start || end) {
    query.datum_pregleda = {
      ...(start ? { $gte: start } : {}),
      ...(end ? { $lt: end } : {}),
    };
  }
}

function medicineSnapshot(medicine, catalogMedicine) {
  return {
    lijek_id: medicine.lijek_id,
    naziv_lijeka: catalogMedicine.naziv,
    doza: medicine.doza,
    ucestalost: medicine.ucestalost,
    trajanje: medicine.trajanje,
    ...(normalizeOptional(medicine.uputstva)
      ? { uputstva: medicine.uputstva }
      : {}),
  };
}

async function loadRelated(Model, query, fields) {
  let result = Model.find(query);
  result = selectQuery(result, fields);
  return result;
}

function safePet(pet) {
  return pet && {
    ljubimac_id: pet.ljubimac_id,
    ime: pet.ime,
    vrsta: pet.vrsta,
  };
}

function safeVet(vet) {
  return vet && {
    veterinar_id: vet.veterinar_id,
    ime: vet.ime,
    prezime: vet.prezime,
  };
}

function safeOwner(owner) {
  return owner && {
    vlasnik_id: owner.vlasnik_id,
    ime: owner.ime,
    prezime: owner.prezime,
  };
}

async function hydrate(records) {
  if (!records.length) return [];
  const petIds = [...new Set(records.map((record) => record.ljubimac_id))];
  const vetIds = [...new Set(records.map((record) => record.veterinar_id))];
  const ownerIds = [...new Set(records.map((record) => record.vlasnik_id))];
  const [pets, vets, owners] = await Promise.all([
    loadRelated(Pet, { _id: { $in: petIds } }, "ljubimac_id ime vrsta"),
    loadRelated(Vet, { _id: { $in: vetIds } }, "veterinar_id ime prezime"),
    loadRelated(Owner, { _id: { $in: ownerIds } }, "vlasnik_id ime prezime"),
  ]);
  const petById = new Map(pets.map((pet) => [pet.ljubimac_id, pet]));
  const vetById = new Map(vets.map((vet) => [vet.veterinar_id, vet]));
  const ownerById = new Map(owners.map((owner) => [owner.vlasnik_id, owner]));

  return records.map((record) => ({
    pregled_id: record.pregled_id,
    rezervacija_id: record.rezervacija_id,
    ljubimac_id: record.ljubimac_id,
    veterinar_id: record.veterinar_id,
    vlasnik_id: record.vlasnik_id,
    evidentirao_veterinar_id: record.evidentirao_veterinar_id,
    datum_pregleda: record.datum_pregleda,
    razlog_dolaska: record.razlog_dolaska,
    nalaz: record.nalaz,
    dijagnoza: record.dijagnoza,
    simptomi_i_anamneza: record.simptomi_i_anamneza,
    tezina: record.tezina,
    temperatura: record.temperatura,
    napomene_o_terapiji: record.napomene_o_terapiji,
    preporuke: record.preporuke,
    datum_naredne_kontrole: record.datum_naredne_kontrole,
    lijekovi: record.lijekovi ?? [],
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    pet: safePet(petById.get(record.ljubimac_id)),
    veterinar: safeVet(vetById.get(record.veterinar_id)),
    vlasnik: safeOwner(ownerById.get(record.vlasnik_id)),
  }));
}

async function create(data, auth) {
  assertDatabaseReady();
  await ensureIndexes();
  const veterinarId = vetIdFromAuth(auth);
  const fieldErrors = validator.createExamination(data);
  if (Object.keys(fieldErrors).length) throw invalidData(fieldErrors);
  const now = new Date(Date.now());
  const session = await mongoose.startSession();
  let created;

  try {
    await session.withTransaction(async () => {
      const reservation = await sessionQuery(
        Reservation.findOne({ _id: data.rezervacija_id }),
        session
      );
      if (!reservation) throw notFound("Rezervacija nije pronađena.");
      if (reservation.veterinar_id !== veterinarId) {
        throw new AppError(403, "Nemate dozvolu za evidentiranje pregleda za ovaj termin.");
      }

      const status = recordStatus(reservation);
      if (status === reservationStatuses.PENDING) {
        throw new AppError(409, "Medicinski pregled nije moguće evidentirati za nepotvrđen termin.");
      }
      if (status === reservationStatuses.CANCELLED) {
        throw new AppError(409, "Medicinski pregled nije moguće evidentirati za otkazani termin.");
      }
      if (status === reservationStatuses.NO_SHOW) {
        throw new AppError(409, "Medicinski pregled nije moguće evidentirati za termin sa nedolaskom.");
      }
      if (![reservationStatuses.CONFIRMED, reservationStatuses.COMPLETED].includes(status)) {
        throw new AppError(409, "Status rezervacije ne dozvoljava evidentiranje pregleda.");
      }
      if (new Date(reservation.datum).getTime() > now.getTime()) {
        throw new AppError(409, "Medicinski pregled nije moguće evidentirati prije zakazanog vremena.");
      }

      const existing = await sessionQuery(
        Examination.findOne({ rezervacija_id: reservation.rezervacija_id }),
        session
      );
      if (existing) {
        throw new AppError(409, "Za ovaj termin već postoji evidentiran medicinski pregled.");
      }

      const prescribed = data.lijekovi ?? [];
      let medicinesToSave = prescribed;
      let catalogMedicines = [];
      if (prescribed.length) {
        let medicineQuery = Medicine.find({
          _id: { $in: prescribed.map((medicine) => medicine.lijek_id) },
        });
        medicineQuery = selectQuery(medicineQuery, "lijek_id naziv");
        catalogMedicines = await sessionQuery(medicineQuery, session);
        const catalogById = new Map(catalogMedicines.map((medicine) => [
          medicine.lijek_id ?? medicine._id,
          medicine,
        ]));
        if (prescribed.some((medicine) => !catalogById.has(medicine.lijek_id))) {
          throw new AppError(422, "Odabrani lijek nije dostupan.", {
            lijekovi: ["Odabrani lijek nije dostupan."],
          });
        }
        medicinesToSave = prescribed.map((medicine) =>
          medicineSnapshot(medicine, catalogById.get(medicine.lijek_id))
        );
      }

      const counter = await Counter.findOneAndUpdate(
        { _id: "examinations" },
        { $inc: { sequence: 1 } },
        { new: true, upsert: true, setDefaultsOnInsert: false, session }
      );
      const record = {
        _id: counter.sequence,
        pregled_id: counter.sequence,
        rezervacija_id: reservation.rezervacija_id,
        ljubimac_id: reservation.ljubimac_id,
        veterinar_id: reservation.veterinar_id,
        vlasnik_id: reservation.vlasnik_id,
        evidentirao_veterinar_id: veterinarId,
        datum_pregleda: now,
        razlog_dolaska: data.razlog_dolaska,
        nalaz: data.nalaz,
        dijagnoza: data.dijagnoza,
        ...(normalizeOptional(data.simptomi_i_anamneza)
          ? { simptomi_i_anamneza: data.simptomi_i_anamneza }
          : {}),
        ...(normalizeOptional(data.tezina) !== undefined
          ? { tezina: data.tezina }
          : {}),
        ...(normalizeOptional(data.temperatura) !== undefined
          ? { temperatura: data.temperatura }
          : {}),
        ...(normalizeOptional(data.napomene_o_terapiji)
          ? { napomene_o_terapiji: data.napomene_o_terapiji }
          : {}),
        ...(normalizeOptional(data.preporuke)
          ? { preporuke: data.preporuke }
          : {}),
        ...(normalizeOptional(data.datum_naredne_kontrole)
          ? { datum_naredne_kontrole: data.datum_naredne_kontrole }
          : {}),
        lijekovi: medicinesToSave,
      };
      [created] = await Examination.create([record], { session });

      if (status === reservationStatuses.CONFIRMED) {
        const statusCondition = reservation.status
          ? { status: reservation.status }
          : { $or: [{ status: { $exists: false } }, { status: null }] };
        const updated = await Reservation.findOneAndUpdate(
          {
            _id: reservation._id,
            veterinar_id: veterinarId,
            vlasnik_id: reservation.vlasnik_id,
            ljubimac_id: reservation.ljubimac_id,
            datum: { $lte: now },
            ...statusCondition,
          },
          {
            $set: {
              status: reservationStatuses.COMPLETED,
              statusChangedAt: now,
              statusChangedByRole: "vet",
              statusChangedById: veterinarId,
            },
          },
          { new: true, session }
        );
        if (!updated) {
          throw new AppError(409, "Status rezervacije se promijenio tokom evidentiranja pregleda.");
        }
      }
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError(409, "Za ovaj termin već postoji evidentiran medicinski pregled.");
    }
    throw error;
  } finally {
    await session.endSession();
  }

  return (await hydrate([created]))[0];
}

async function getAll(auth, filters = {}) {
  assertDatabaseReady();
  const query = {};
  makeDateFilter(query, filters);
  const petId = idFilter(filters.ljubimac_id, "ljubimac_id");
  if (auth.role === "owner") {
    if (petId !== undefined) {
      const pet = await Pet.findOne({ _id: petId, vlasnik_id: auth.user.vlasnik_id });
      if (!pet) throw new AppError(403, "Nemate dozvolu za pristup ovom zdravstvenom kartonu.");
      query.ljubimac_id = petId;
    } else {
      let petQuery = Pet.find({ vlasnik_id: auth.user.vlasnik_id });
      petQuery = selectQuery(petQuery, "ljubimac_id");
      const pets = await petQuery;
      const ownedPetIds = pets.map((pet) => pet.ljubimac_id);
      if (!ownedPetIds.length) return [];
      query.ljubimac_id = { $in: ownedPetIds };
    }
  } else if (petId !== undefined) {
    query.ljubimac_id = petId;
  }

  if (auth.role === "vet") {
    query.evidentirao_veterinar_id = vetIdFromAuth(auth);
  } else if (auth.role === "admin") {
    const veterinarianId = idFilter(filters.veterinar_id, "veterinar_id");
    if (veterinarianId !== undefined) query.veterinar_id = veterinarianId;
  }

  let examinations = Examination.find(query);
  examinations = sortQuery(examinations, { datum_pregleda: -1, _id: -1 });
  return hydrate(await examinations);
}

async function getById(value, auth) {
  assertDatabaseReady();
  const id = idFromParam(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw notFound("Medicinski pregled nije pronađen.");
  const examination = await Examination.findById(id);
  if (!examination) throw notFound("Medicinski pregled nije pronađen.");

  if (auth.role === "owner") {
    const pet = await Pet.findOne({
      _id: examination.ljubimac_id,
      vlasnik_id: auth.user.vlasnik_id,
    });
    if (!pet) throw new AppError(403, "Nemate dozvolu za pristup ovom zdravstvenom kartonu.");
  } else if (auth.role === "vet") {
    const veterinarianId = vetIdFromAuth(auth);
    const ownsRecord = examination.evidentirao_veterinar_id === veterinarianId;
    const assigned = !ownsRecord
      ? await Reservation.exists({
          veterinar_id: veterinarianId,
          ljubimac_id: examination.ljubimac_id,
          datum: { $gt: new Date(Date.now() - reservationConfig.durationMinutes * 60000) },
          $or: [
            { status: reservationStatuses.CONFIRMED },
            { status: { $exists: false } },
            { status: null },
          ],
        })
      : true;
    if (!assigned) {
      throw new AppError(403, "Nemate dozvolu za pristup ovom medicinskom pregredu.");
    }
  } else if (auth.role !== "admin") {
    throw new AppError(403, "Nemate dozvolu za ovu radnju.");
  }
  return (await hydrate([examination]))[0];
}

async function getPetHistory(value, auth, filters = {}) {
  assertDatabaseReady();
  const petId = idFromParam(value);
  if (!Number.isSafeInteger(petId) || petId <= 0) throw notFound("Ljubimac nije pronađen.");
  const pet = await Pet.findById(petId);
  if (!pet) throw notFound("Ljubimac nije pronađen.");

  if (auth.role === "owner" && pet.vlasnik_id !== auth.user.vlasnik_id) {
    throw new AppError(403, "Nemate dozvolu za pristup ovom zdravstvenom kartonu.");
  }
  if (auth.role === "vet") {
    const veterinarianId = vetIdFromAuth(auth);
    const currentOrUpcomingAppointment = await Reservation.exists({
      veterinar_id: veterinarianId,
      ljubimac_id: pet.ljubimac_id,
      datum: { $gt: new Date(Date.now() - reservationConfig.durationMinutes * 60000) },
      $or: [
        { status: reservationStatuses.CONFIRMED },
        { status: { $exists: false } },
        { status: null },
      ],
    });
    if (!currentOrUpcomingAppointment) {
      throw new AppError(403, "Nemate dozvolu za pristup ovom zdravstvenom kartonu.");
    }
  } else if (!["owner", "admin"].includes(auth.role)) {
    throw new AppError(403, "Nemate dozvolu za ovu radnju.");
  }
  const query = { ljubimac_id: pet.ljubimac_id };
  makeDateFilter(query, filters);
  let examinations = Examination.find(query);
  examinations = sortQuery(examinations, { datum_pregleda: -1, _id: -1 });
  return hydrate(await examinations);
}

async function getMedicines(auth) {
  assertDatabaseReady();
  vetIdFromAuth(auth);
  let query = Medicine.find({});
  query = selectQuery(query, "lijek_id naziv");
  query = sortQuery(query, { naziv: 1 });
  const medicines = await query;
  return medicines.map((medicine) => ({
    lijek_id: medicine.lijek_id ?? medicine._id,
    naziv: medicine.naziv,
  }));
}

export default {
  create,
  ensureIndexes,
  getAll,
  getById,
  getMedicines,
  getPetHistory,
};
