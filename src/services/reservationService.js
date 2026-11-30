import Reservation from "../models/Reservation.js";
import Pet from "../models/Pet.js";
import Owner from "../models/Owner.js";
import Vet from "../models/Vet.js";
import errors from "../utils/errors.js";
import ids from "../utils/ids.js";
import shared from "./shared.js";
import reservationConfig from "../config/reservation.js";

const { assertDatabaseReady, AppError, notFound } = errors;
const { idFromParam } = ids;
const { createRecord } = shared;

function localAppointmentParts(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: reservationConfig.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    minutes: Number(values.hour) * 60 + Number(values.minute),
  };
}

function validateAppointmentDate(date) {
  if (Number.isNaN(date.getTime())) throw new AppError(422, "Datum i vrijeme nisu u ispravnom formatu.");
  if (date.getTime() <= Date.now()) throw new AppError(422, "Nije moguće rezervisati termin u prošlosti.");
  const local = localAppointmentParts(date);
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

  const vet = await Vet.findOne({
    _id: data.veterinar_id,
    status: 1,
  });
  if (!vet) {
    throw new AppError(422, "Izabrani veterinar nije aktivan.");
  }

  const date = new Date(data.datum);
  validateAppointmentDate(date);
  const end = new Date(date.getTime() + reservationConfig.durationMinutes * 60000);
  const vetCandidates = await Reservation.find({
    veterinar_id: vet.veterinar_id,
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

  const reservation = await createRecord(
    Reservation,
    "reservations",
    "rezervacija_id",
    {
      datum: date,
      vlasnik_id: pet.vlasnik_id,
      veterinar_id: vet.veterinar_id,
      ljubimac_id: pet.ljubimac_id,
    }
  );
  return Reservation.findById(reservation._id)
    .populate("owner")
    .populate("pet")
    .populate("vet");
}

async function remove(value, auth) {
  assertDatabaseReady();
  const id = idFromParam(value);
  const reservation = Number.isNaN(id)
    ? null
    : await Reservation.findById(id);
  if (!reservation) {
    throw notFound("Rezervacija nije pronađena.");
  }
  if (
    auth.role !== "admin" &&
    reservation.vlasnik_id !== auth.user.vlasnik_id
  ) {
    throw new AppError(403, "Zabranjen pristup.");
  }
  await reservation.deleteOne();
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
  const start = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  const reservations = await Reservation.find({
    veterinar_id: vet.veterinar_id,
    datum: { $gte: start, $lt: end },
  }).select("datum");
  const occupied = reservations.map((item) => item.datum.toISOString());
  return {
    veterinar_id: vetId,
    datum: dateValue,
    zauzeti_termini: occupied,
  };
}

export default { getAll, create, remove, availability };
