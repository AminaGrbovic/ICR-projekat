import bcrypt from "bcryptjs";
import VetAccount from "../models/VetAccount.js";
import Vet from "../models/Vet.js";
import Reservation from "../models/Reservation.js";
import reservationStatuses from "../config/reservationStatuses.js";
import authValidators from "../validators/auth.js";
import errors from "../utils/errors.js";
import ids from "../utils/ids.js";
import usernameService from "./usernameService.js";

const { assertDatabaseReady, AppError, notFound, validationError } = errors;
const { idFromParam } = ids;

function parseVetId(value) {
  const id = idFromParam(value);
  return Number.isSafeInteger(id) && id > 0 ? id : NaN;
}

function vetIdFromAuth(auth) {
  if (auth?.role !== "vet" || !auth.user?.veterinar_id || !auth.account) {
    throw new AppError(403, "Nemate dozvolu za ovu radnju.");
  }
  return auth.user.veterinar_id;
}

function safeAccount(account) {
  return {
    veterinar_id: account.veterinar_id,
    username: account.username,
    createdAt: account.createdAt ?? null,
  };
}

function validateAccount(data) {
  const fieldErrors = authValidators.createVetAccount(data);
  if (Object.keys(fieldErrors).length) throw validationError(fieldErrors);
}

async function createAccount(value, data) {
  assertDatabaseReady();
  validateAccount(data);
  const id = parseVetId(value);
  if (Number.isNaN(id)) throw notFound("Veterinar nije pronađen.");

  const vet = await Vet.findOne({ _id: id, status: 1 });
  if (!vet) throw notFound("Aktivni veterinar nije pronađen.");
  if (await VetAccount.exists({ veterinar_id: id })) {
    throw new AppError(409, "Veterinar već ima korisnički nalog.");
  }
  if ((await usernameService.findAccountRoles(data.username)).length) {
    throw new AppError(409, "Korisničko ime već postoji.");
  }

  try {
    const account = await VetAccount.create({
      veterinar_id: vet.veterinar_id,
      username: data.username.trim(),
      passwordHash: await bcrypt.hash(data.password, 10),
      tokenVersion: 0,
    });
    return safeAccount(account);
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError(409, "Veterinar već ima nalog ili korisničko ime već postoji.");
    }
    throw error;
  }
}

async function getAccount(value) {
  assertDatabaseReady();
  const id = parseVetId(value);
  if (Number.isNaN(id)) throw notFound("Veterinar nije pronađen.");
  const vet = await Vet.findById(id);
  if (!vet) throw notFound("Veterinar nije pronađen.");
  const account = await VetAccount.findOne({ veterinar_id: id });
  return {
    hasAccount: Boolean(account),
    veterinar_id: id,
    ...(account ? safeAccount(account) : {}),
  };
}

async function getMe(auth) {
  assertDatabaseReady();
  vetIdFromAuth(auth);
  const vet = auth.user;
  return {
    veterinar_id: vet.veterinar_id,
    ime: vet.ime,
    prezime: vet.prezime,
    username: auth.account.username,
    specijalizacija: vet.specijalizacija,
    kontakt: vet.kontakt ?? null,
    status: vet.status,
  };
}

function petSummary(pet) {
  if (!pet) return null;
  return {
    ljubimac_id: pet.ljubimac_id,
    ime: pet.ime,
    vrsta: pet.vrsta,
    kategorija: pet.kategorija ?? null,
    rasa: pet.rasa ?? null,
    pol: pet.pol ?? null,
    datum_rodjenja: pet.datum_rodjenja ?? null,
    tezina: pet.tezina ?? null,
  };
}

function reservationSummary(reservation) {
  return {
    rezervacija_id: reservation.rezervacija_id,
    datum: reservation.datum,
    status: reservation.status ?? reservationStatuses.CONFIRMED,
    pet: petSummary(reservation.pet),
    owner: reservation.owner
      ? { ime: reservation.owner.ime, prezime: reservation.owner.prezime }
      : null,
  };
}

function populateReservation(query) {
  return query
    .populate("pet", "ljubimac_id ime vrsta kategorija rasa pol datum_rodjenja tezina")
    .populate("owner", "vlasnik_id ime prezime");
}

async function getReservations(auth) {
  assertDatabaseReady();
  const veterinarId = vetIdFromAuth(auth);
  const query = Reservation.find({ veterinar_id: veterinarId }).sort({ datum: 1 });
  const reservations = await populateReservation(query);
  return reservations.map(reservationSummary);
}

async function getReservation(value, auth) {
  assertDatabaseReady();
  const veterinarId = vetIdFromAuth(auth);
  const id = parseVetId(value);
  if (Number.isNaN(id)) throw notFound("Rezervacija nije pronađena.");
  const reservation = await populateReservation(
    Reservation.findOne({ _id: id, veterinar_id: veterinarId })
  );
  if (!reservation) throw notFound("Rezervacija nije pronađena.");
  return reservationSummary(reservation);
}

async function changePassword(auth, data) {
  assertDatabaseReady();
  const veterinarId = vetIdFromAuth(auth);
  const fieldErrors = authValidators.changePassword(data);
  if (Object.keys(fieldErrors).length) throw validationError(fieldErrors);

  const account = await VetAccount.findOne({ veterinar_id: veterinarId }).select("+passwordHash");
  if (!account) throw notFound("Nalog nije pronađen.");
  const currentMatches = await bcrypt.compare(
    data.current_password,
    account.passwordHash.replace(/^\$2y\$/, "$2b$")
  );
  if (!currentMatches) throw new AppError(403, "Trenutna lozinka nije ispravna.");

  account.passwordHash = await bcrypt.hash(data.new_password, 10);
  account.tokenVersion = (account.tokenVersion ?? 0) + 1;
  await account.save();
}

export default {
  createAccount,
  getAccount,
  getMe,
  getReservations,
  getReservation,
  changePassword,
};
