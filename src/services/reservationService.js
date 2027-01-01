import Reservation from "../models/Reservation.js";
import Pet from "../models/Pet.js";
import Owner from "../models/Owner.js";
import Vet from "../models/Vet.js";
import errors from "../utils/errors.js";
import ids from "../utils/ids.js";
import shared from "./shared.js";
import reservationConfig from "../config/reservation.js";
import reservationStatuses from "../config/reservationStatuses.js";
import petCategories from "../config/petCategories.js";

const { assertDatabaseReady, AppError, notFound } = errors;
const { idFromParam } = ids;
const { createRecord } = shared;

const ACTIVE_STATUSES = reservationStatuses.ACTIVE;
const activeStatusFilter = { $or: [{ status: { $in: ACTIVE_STATUSES } }, { status: { $exists: false } }] };
const ownerLocks = new Map();

async function acquireOwnerLock(ownerId) {
  const now = Date.now();
  const memory = ownerLocks.get(ownerId);
  if (memory && memory.until > now) return null;
  const token = `${process.pid}:${now}:${Math.random().toString(36).slice(2)}`;
  try {
    const owner = await Owner.findOneAndUpdate(
      {
        _id: ownerId,
        $or: [
          { reservationLockUntil: { $exists: false } },
          { reservationLockUntil: null },
          { reservationLockUntil: { $lte: new Date(now) } },
        ],
      },
      { $set: { reservationLockToken: token, reservationLockUntil: new Date(now + 10000) } },
      { new: true }
    );
    if (owner) {
      ownerLocks.set(ownerId, { token, until: now + 10000 });
      return token;
    }
  } catch (error) {
    throw new AppError(503, "Nije moguće pouzdano zaključati kreiranje termina. Pokušajte ponovo.");
  }
  return null;
}

async function releaseOwnerLock(ownerId, token) {
  ownerLocks.delete(ownerId);
  try {
    await Owner.updateOne(
      { _id: ownerId, reservationLockToken: token },
      { $unset: { reservationLockToken: 1, reservationLockUntil: 1 } }
    );
  } catch {
    // The short-lived lock expires automatically if release fails.
  }
}

async function assertOwnerReservationLimits(ownerId, petId) {
  const now = new Date();
  const [ownerActive, petActive, recent] = await Promise.all([
    Reservation.find({
      vlasnik_id: ownerId,
      ...activeStatusFilter,
      datum: { $gt: now },
    }),
    Reservation.find({
      ljubimac_id: petId,
      ...activeStatusFilter,
      datum: { $gt: now },
    }),
    Reservation.find({
      vlasnik_id: ownerId,
      createdAt: { $gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
    }),
  ]);
  if (ownerActive.length >= reservationConfig.maxActiveReservationsPerOwner) {
    throw new AppError(
      409,
      "Već imate maksimalan broj aktivnih termina. Novi termin možete rezervisati nakon završetka ili otkazivanja nekog postojećeg termina."
    );
  }
  if (petActive.length >= reservationConfig.maxActiveReservationsPerPet) {
    throw new AppError(
      409,
      "Ovaj ljubimac već ima maksimalan broj predstojećih termina. Termin možete rezervisati nakon završetka ili otkazivanja postojećeg."
    );
  }
  if (recent.length >= reservationConfig.maxCreatedReservationsPerOwner24h) {
    throw new AppError(
      429,
      "Dostigli ste ograničenje kreiranih termina u posljednja 24 sata. Pokušajte ponovo kasnije."
    );
  }
}

function statusOf(reservation) {
  return reservation.status || reservationStatuses.CONFIRMED;
}

function actorFields(auth) {
  return {
    role: auth.role,
    id: auth.role === "admin" ? auth.user.admin_id : auth.user.vlasnik_id,
  };
}

function zonedDateTimeToUtc(year, month, day, hour = 0, minute = 0) {
  const desiredUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  let result = desiredUtc;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: reservationConfig.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = Object.fromEntries(
      formatter.formatToParts(new Date(result))
        .filter((part) => part.type !== "literal")
        .map((part) => [part.type, part.value])
    );
    const representedUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second)
    );
    const adjustment = desiredUtc - representedUtc;
    if (adjustment === 0) break;
    result += adjustment;
  }
  return new Date(result);
}

function localAppointmentParts(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: reservationConfig.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    minutes: Number(values.hour) * 60 + Number(values.minute),
    seconds: Number(values.second),
  };
}

function validateAppointmentDate(date) {
  if (Number.isNaN(date.getTime())) throw new AppError(422, "Datum i vrijeme nisu u ispravnom formatu.");
  if (date.getUTCSeconds() !== 0 || date.getUTCMilliseconds() !== 0) {
    throw new AppError(422, "Termin mora početi tačno na 30-minutnom slotu.");
  }
  if (date.getTime() <= Date.now()) throw new AppError(422, "Nije moguće rezervisati termin u prošlosti.");
  const local = localAppointmentParts(date);
  if (local.seconds !== 0) {
    throw new AppError(422, "Termin mora početi tačno na 30-minutnom slotu.");
  }
  const [startHour, startMinute] = reservationConfig.workdayStart.split(":").map(Number);
  const [endHour, endMinute] = reservationConfig.workdayEnd.split(":").map(Number);
  const start = startHour * 60 + startMinute;
  const end = endHour * 60 + endMinute;
  if (local.minutes < start || local.minutes >= end
      || local.minutes % reservationConfig.durationMinutes !== 0
      || local.minutes + reservationConfig.durationMinutes > end) {
    throw new AppError(422, "Termin mora biti u radnom vremenu na 30-minutnim slotovima.");
  }
}

async function getAll(auth) {
  assertDatabaseReady();
  const query =
    auth.role === "admin" ? {} : { vlasnik_id: auth.user.vlasnik_id };
  const reservations = await Reservation.find(query)
    .sort({ datum: 1 })
    .populate("owner")
    .populate("pet")
    .populate("vet");
  return reservations;
}

async function create(data, auth) {
  assertDatabaseReady();
  const petQuery = { _id: data.ljubimac_id, status: 1 };
  if (auth.role !== "admin") {
    petQuery.vlasnik_id = auth.user.vlasnik_id;
  }
  const pet = await Pet.findOne(petQuery);
  if (!pet) {
    throw new AppError(
      403,
      auth.role === "admin"
        ? "Izabrani ljubimac nije aktivan."
        : "Možete rezervisati termin samo za svog aktivnog ljubimca."
    );
  }

  const owner = await Owner.findOne({ vlasnik_id: pet.vlasnik_id, status: 1 });
  if (!owner) {
    throw new AppError(422, "Vlasnik izabranog ljubimca nije aktivan.");
  }

  let ownerLockToken = null;
  if (auth.role === "owner") {
    for (let attempt = 0; attempt < 10 && !ownerLockToken; attempt += 1) {
      ownerLockToken = await acquireOwnerLock(owner.vlasnik_id);
      if (!ownerLockToken) await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (!ownerLockToken) {
      throw new AppError(409, "Zahtjev za termin se trenutno obrađuje. Pokušajte ponovo.");
    }
  }

  try {
  const vet = await Vet.findOne({
    _id: data.veterinar_id,
    status: 1,
  });
  if (!vet) {
    throw new AppError(422, "Izabrani veterinar nije aktivan.");
  }

  const petCategory = pet.kategorija || petCategories.infer(pet.vrsta);
  if (!petCategory) {
    throw new AppError(422, "Potrebno je dopuniti kategoriju ljubimca prije zakazivanja termina.");
  }
  if (petCategories.hasKnownSpeciesMismatch(pet.vrsta, petCategory)) {
    throw new AppError(422, "Izabrana vrsta i kategorija ljubimca nisu usklađene.");
  }
  if (vet.specijalizacija !== petCategory) {
    throw new AppError(422, "Odabrani veterinar nije specijalizovan za ovu kategoriju životinja.");
  }

  const date = new Date(data.datum);
  validateAppointmentDate(date);
  const end = new Date(date.getTime() + reservationConfig.durationMinutes * 60000);
  const vetCandidates = await Reservation.find({
    veterinar_id: vet.veterinar_id,
    ...activeStatusFilter,
    datum: {
      $gte: new Date(date.getTime() - reservationConfig.durationMinutes * 60000),
      $lt: end,
    },
  });
  const vetConflict = vetCandidates.find((item) => date.getTime() < item.datum.getTime() + reservationConfig.durationMinutes * 60000
    && item.datum.getTime() < end.getTime());
  if (vetConflict) {
    throw new AppError(409, "Odabrani veterinar je već zauzet u ovom terminu. Odaberite drugog veterinara ili drugi termin.");
  }
  const petCandidates = await Reservation.find({
    ljubimac_id: pet.ljubimac_id,
    ...activeStatusFilter,
    datum: {
      $gte: new Date(date.getTime() - reservationConfig.durationMinutes * 60000),
      $lt: end,
    },
  });
  const petConflict = petCandidates.find((item) => date.getTime() < item.datum.getTime() + reservationConfig.durationMinutes * 60000
    && item.datum.getTime() < end.getTime());
  if (petConflict) {
    throw new AppError(409, "Ovaj ljubimac već ima preklapajući termin. Odaberite drugo vrijeme.");
  }
  if (auth.role === "owner") {
    await assertOwnerReservationLimits(owner.vlasnik_id, pet.ljubimac_id);
  }

  const actor = actorFields(auth);
  const now = new Date();
  const status = auth.role === "admin"
    ? reservationStatuses.CONFIRMED
    : reservationStatuses.PENDING;
    const reservation = await createRecord(
      Reservation,
      "reservations",
      "rezervacija_id",
      {
        datum: date,
        vlasnik_id: pet.vlasnik_id,
        veterinar_id: vet.veterinar_id,
        ljubimac_id: pet.ljubimac_id,
        status,
        statusChangedAt: now,
        statusChangedByRole: actor.role,
        statusChangedById: actor.id,
      }
    );
    const created = Reservation.findById(reservation._id)
      .populate("owner")
      .populate("pet")
      .populate("vet");
    return created;
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError(409, "Odabrani termin je upravo rezervisan. Odaberite drugo vrijeme ili drugog veterinara.");
    }
    throw error;
  } finally {
    if (ownerLockToken) await releaseOwnerLock(owner.vlasnik_id, ownerLockToken);
  }
}

async function remove(value, auth) {
  return changeStatus(value, reservationStatuses.CANCELLED, auth, { reason: "Termin otkazan." });
}

async function changeStatus(value, requestedStatus, auth, options = {}) {
  assertDatabaseReady();
  if (!["owner", "admin"].includes(auth.role)) {
    throw new AppError(403, "Nemate dozvolu za ovu radnju.");
  }
  if (!Object.values(reservationStatuses).includes(requestedStatus)
      || typeof requestedStatus !== "string") {
    throw new AppError(422, "Neispravan status rezervacije.");
  }

  const id = idFromParam(value);
  if (Number.isNaN(id)) throw notFound("Rezervacija nije pronađena.");
  const reservation = await Reservation.findById(id);
  if (!reservation) throw notFound("Rezervacija nije pronađena.");

  if (auth.role !== "admin" && reservation.vlasnik_id !== auth.user.vlasnik_id) {
    throw new AppError(403, "Ne možete mijenjati tuđu rezervaciju.");
  }

  const currentStatus = statusOf(reservation);
  if (reservationStatuses.FINAL.includes(currentStatus)) {
    throw new AppError(409, "Završni status rezervacije ne može biti mijenjan.");
  }

  const now = Date.now();
  const appointmentStart = reservation.datum.getTime();
  const appointmentEnd = appointmentStart + reservationConfig.durationMinutes * 60000;
  let allowed = false;

  if (auth.role === "admin") {
    if (currentStatus === reservationStatuses.PENDING
        && requestedStatus === reservationStatuses.CONFIRMED
        && now < appointmentStart) {
      allowed = true;
    } else if (currentStatus === reservationStatuses.PENDING
        && requestedStatus === reservationStatuses.CANCELLED) {
      allowed = true;
    } else if (currentStatus === reservationStatuses.CONFIRMED
        && requestedStatus === reservationStatuses.CANCELLED
        && now < appointmentStart) {
      allowed = true;
    } else if (currentStatus === reservationStatuses.CONFIRMED
        && requestedStatus === reservationStatuses.COMPLETED
        && now >= appointmentStart) {
      allowed = true;
    } else if (currentStatus === reservationStatuses.CONFIRMED
        && requestedStatus === reservationStatuses.NO_SHOW
        && now >= appointmentEnd) {
      allowed = true;
    }
  } else if (requestedStatus === reservationStatuses.CANCELLED
      && ACTIVE_STATUSES.includes(currentStatus)
      && now < appointmentStart) {
    allowed = true;
  }

  if (!allowed) {
    throw new AppError(409, "Ova promjena statusa nije dozvoljena za trenutni termin.");
  }

  const actor = actorFields(auth);
  const changes = {
    status: requestedStatus,
    statusChangedAt: new Date(),
    statusChangedByRole: actor.role,
    statusChangedById: actor.id,
  };
  if (requestedStatus === reservationStatuses.CANCELLED) {
    changes.cancelledAt = new Date();
    changes.cancelledByRole = actor.role;
    changes.cancelledById = actor.id;
    if (options.reason) changes.cancellationReason = options.reason;
  }

  const statusQuery = reservation.status
    ? { status: reservation.status }
    : { $or: [{ status: { $exists: false } }, { status: null }] };
  const updated = await Reservation.findOneAndUpdate(
    { _id: reservation._id, ...statusQuery },
    { $set: changes },
    { new: true }
  );
  if (!updated) {
    throw new AppError(409, "Status rezervacije se promijenio. Osvježite podatke i pokušajte ponovo.");
  }
  return updated.populate ? updated.populate(["owner", "pet", "vet"]) : updated;
}

async function availability(vetId, dateValue, auth) {
  assertDatabaseReady();
  if (!Number.isSafeInteger(vetId) || vetId <= 0
      || !/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
    throw new AppError(422, "Neispravni parametri dostupnosti.");
  }
  const vet = await Vet.findOne({ _id: vetId, status: 1 });
  if (!vet) throw new AppError(404, "Veterinar nije pronađen.");
  const [year, month, day] = dateValue.split("-").map(Number);
  const start = zonedDateTimeToUtc(year, month, day, 0, 0);
  const end = zonedDateTimeToUtc(year, month, day + 1, 0, 0);
  const reservations = await Reservation.find({
    veterinar_id: vet.veterinar_id,
    ...activeStatusFilter,
    datum: { $gte: start, $lt: end },
  }).select("datum");
  const occupied = reservations.map((item) => item.datum.toISOString());
  return {
    veterinar_id: vetId,
    datum: dateValue,
    zauzeti_termini: occupied,
  };
}

export default { getAll, create, remove, changeStatus: changeStatus, availability };
