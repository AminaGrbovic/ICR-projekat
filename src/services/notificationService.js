import Admin from "../models/Admin.js";
import Examination from "../models/Examination.js";
import Notification from "../models/Notification.js";
import Pet from "../models/Pet.js";
import Reservation from "../models/Reservation.js";
import database from "../config/database.js";
import reservationStatuses from "../config/reservationStatuses.js";
import errors from "../utils/errors.js";

const { assertDatabaseReady, AppError, notFound } = errors;
const clinicTimeZone = "Europe/Sarajevo";
const pageSizeDefault = 20;
const pageSizeMaximum = 50;
const offsetMaximum = 10000;
const reminderWindows = [
  { type: "reservation_reminder_24h", lower: 23 * 60 * 60 * 1000, upper: 24 * 60 * 60 * 1000, label: "24 sata" },
  { type: "reservation_reminder_1h", lower: 45 * 60 * 1000, upper: 60 * 60 * 1000, label: "1 sat" },
];

let indexesReady;

function ensureIndexes() {
  if (!indexesReady) {
    indexesReady = Notification.createIndexes().catch((error) => {
      indexesReady = undefined;
      throw error;
    });
  }
  return indexesReady;
}

function recipient(auth) {
  const id = auth?.role === "admin"
    ? auth.user?.admin_id
    : auth?.role === "owner"
      ? auth.user?.vlasnik_id
      : auth?.role === "vet"
        ? auth.user?.veterinar_id
        : undefined;
  if (!["admin", "owner", "vet"].includes(auth?.role) || !Number.isSafeInteger(id) || id <= 0) {
    throw new AppError(403, "Nemate dozvolu za ovu radnju.");
  }
  return { recipient_role: auth.role, recipient_id: id };
}

function asPlainObject(value) {
  return value?.toObject ? value.toObject() : value;
}

function localDateKey(value = new Date()) {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: clinicTimeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(value)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value])
  );
  return `${values.year}-${values.month}-${values.day}`;
}

function displayDateTime(value) {
  return new Intl.DateTimeFormat("sr-Latn", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: clinicTimeZone,
  }).format(new Date(value));
}

function displayDateOnly(value) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : new Intl.DateTimeFormat("sr-Latn", {
      dateStyle: "long",
      timeZone: "UTC",
    }).format(date);
}

function safeText(value, fallback = "", maxLength = 500) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, maxLength) : fallback;
}

function serialize(notification) {
  const value = asPlainObject(notification);
  return {
    notification_id: String(value._id),
    type: value.type,
    title: value.title,
    description: value.description,
    ...(Number.isSafeInteger(value.rezervacija_id) ? { rezervacija_id: value.rezervacija_id } : {}),
    ...(Number.isSafeInteger(value.ljubimac_id) ? { ljubimac_id: value.ljubimac_id } : {}),
    ...(Number.isSafeInteger(value.pregled_id) ? { pregled_id: value.pregled_id } : {}),
    is_read: Boolean(value.is_read),
    read_at: value.read_at || null,
    createdAt: value.createdAt,
  };
}

function buildEvent(recipientId, role, type, title, description, references, eventKey) {
  return {
    recipient_id: recipientId,
    recipient_role: role,
    type,
    title: safeText(title, "", 120),
    description: safeText(description, "", 500),
    ...references,
    event_key: eventKey,
  };
}

function reservationIdOf(reservation) {
  return reservation?.rezervacija_id ?? reservation?._id;
}

function petNameOf(reservation) {
  return safeText(reservation?.pet?.ime, "ljubimac") || "ljubimac";
}

async function writeEvents(events) {
  if (!events.length) return;
  try {
    assertDatabaseReady();
    await ensureIndexes();
  } catch (error) {
    console.error("Notifications are unavailable; skipping event delivery:", error.message);
    return;
  }

  await Promise.all(events.map(async (event) => {
    try {
      await Notification.updateOne(
        {
          recipient_role: event.recipient_role,
          recipient_id: event.recipient_id,
          event_key: event.event_key,
        },
        { $setOnInsert: { ...event, is_read: false, createdAt: new Date(Date.now()) } },
        { upsert: true }
      );
    } catch (error) {
      if (error?.code !== 11000) {
        console.error("Failed to create a notification:", error.message);
      }
    }
  }));
}

async function adminRecipients() {
  const admins = await Admin.find({}, "admin_id");
  return admins
    .map((admin) => admin.admin_id)
    .filter((id) => Number.isSafeInteger(id) && id > 0);
}

async function addAdminEvents(events, build) {
  try {
    for (const id of await adminRecipients()) events.push(build(id));
  } catch (error) {
    console.error("Failed to resolve administrator notification recipients:", error.message);
  }
}

async function onReservationCreated(reservation, auth) {
  try {
    const id = reservationIdOf(reservation);
    const ownerId = reservation?.vlasnik_id;
    const vetId = reservation?.veterinar_id;
    const petId = reservation?.ljubimac_id;
    if (![id, ownerId, vetId, petId].every((value) => Number.isSafeInteger(value) && value > 0)) {
      console.error("Skipping reservation notifications because a required reference is invalid.");
      return;
    }
    const dateTime = displayDateTime(reservation.datum);
    const petName = petNameOf(reservation);
    const references = { rezervacija_id: id, ljubimac_id: petId };
    const events = [];

    if (reservation.status === reservationStatuses.PENDING && auth.role === "owner") {
      events.push(buildEvent(
        ownerId, "owner", "reservation_requested", "Zahtjev za termin je poslan",
        `Za ${petName} · ${dateTime}. Termin čeka potvrdu administratora.`,
        references, `reservation:${id}:requested:owner`
      ));
      await addAdminEvents(events, (adminId) => buildEvent(
          adminId, "admin", "reservation_requested", "Novi zahtjev za termin",
          `${petName} · ${dateTime}. Zahtjev čeka potvrdu.`,
          references, `reservation:${id}:requested:admin:${adminId}`
        ));
    } else if (reservation.status === reservationStatuses.CONFIRMED) {
      events.push(buildEvent(
        ownerId, "owner", "reservation_confirmed", "Termin je potvrđen",
        `${petName} · ${dateTime}.`,
        references, `reservation:${id}:confirmed:owner`
      ));
      events.push(buildEvent(
        vetId, "vet", "reservation_confirmed", "Novi termin je dodijeljen",
        `${petName} · ${dateTime}.`,
        references, `reservation:${id}:confirmed:vet`
      ));
    }
    await writeEvents(events);
  } catch (error) {
    console.error("Failed to prepare reservation notifications:", error.message);
  }
}

async function onReservationStatusChanged(reservation, status, auth) {
  try {
    const id = reservationIdOf(reservation);
    const ownerId = reservation?.vlasnik_id;
    const vetId = reservation?.veterinar_id;
    const petId = reservation?.ljubimac_id;
    if (![id, ownerId, vetId, petId].every((value) => Number.isSafeInteger(value) && value > 0)) {
      console.error("Skipping reservation status notifications because a required reference is invalid.");
      return;
    }
    const references = { rezervacija_id: id, ljubimac_id: petId };
    const events = [];
    if (status === reservationStatuses.CONFIRMED) {
      const description = `${petNameOf(reservation)} · ${displayDateTime(reservation.datum)}.`;
      events.push(buildEvent(ownerId, "owner", "reservation_confirmed", "Termin je potvrđen", description, references, `reservation:${id}:confirmed:owner`));
      events.push(buildEvent(vetId, "vet", "reservation_confirmed", "Novi termin je dodijeljen", description, references, `reservation:${id}:confirmed:vet`));
    } else if (status === reservationStatuses.CANCELLED) {
      let description = `${petNameOf(reservation)} · ${displayDateTime(reservation.datum)}. Termin je otkazan.`;
      const reason = safeText(reservation.cancellationReason, "", 160);
      if (reason) description += ` Razlog: ${reason}`;
      events.push(buildEvent(ownerId, "owner", "reservation_cancelled", "Termin je otkazan", description, references, `reservation:${id}:cancelled:owner`));
      events.push(buildEvent(vetId, "vet", "reservation_cancelled", "Dodijeljeni termin je otkazan", description, references, `reservation:${id}:cancelled:vet`));
      if (auth.role === "owner") {
        await addAdminEvents(events, (adminId) => buildEvent(
            adminId, "admin", "reservation_cancelled", "Vlasnik je otkazao termin",
            `${petNameOf(reservation)} · ${displayDateTime(reservation.datum)}.`,
            references, `reservation:${id}:cancelled:admin:${adminId}`
          ));
      }
    }
    await writeEvents(events);
  } catch (error) {
    console.error("Failed to prepare reservation status notifications:", error.message);
  }
}

async function onExaminationCreated(examination) {
  try {
    const id = examination?.pregled_id;
    const petId = examination?.ljubimac_id;
    const ownerId = examination?.vlasnik_id;
    const vetId = examination?.veterinar_id;
    if (![id, petId, ownerId, vetId].every((value) => Number.isSafeInteger(value) && value > 0)) {
      console.error("Skipping examination notifications because a required reference is invalid.");
      return;
    }
    const petName = safeText(examination.pet?.ime, "ljubimac") || "ljubimac";
    const references = { pregled_id: id, rezervacija_id: examination.rezervacija_id, ljubimac_id: petId };
    const events = [
      buildEvent(
        ownerId, "owner", "examination_recorded", "Medicinski pregled je evidentiran",
        `Veterinar je evidentirao pregled za ${petName}. Detalji su dostupni u zdravstvenom kartonu.`,
        references, `examination:${id}:recorded:owner`
      ),
    ];
    await addAdminEvents(events, (adminId) => buildEvent(
        adminId, "admin", "examination_recorded", "Novi medicinski pregled",
        `Veterinar je evidentirao pregled za ${petName}.`,
        references, `examination:${id}:recorded:admin:${adminId}`
      ));
    await writeEvents(events);
  } catch (error) {
    console.error("Failed to prepare examination notifications:", error.message);
  }
}

async function findReservationReminders(auth) {
  const receiver = recipient(auth);
  if (auth.role === "admin") return [];
  const nowMs = Date.now();
  const events = [];
  for (const window of reminderWindows) {
    const query = {
      status: reservationStatuses.CONFIRMED,
      datum: {
        $gte: new Date(nowMs + window.lower),
        $lte: new Date(nowMs + window.upper),
      },
      ...(auth.role === "owner"
        ? { vlasnik_id: receiver.recipient_id }
        : { veterinar_id: receiver.recipient_id }),
    };
    let reservations = Reservation.find(query);
    if (typeof reservations.populate === "function") {
      reservations = reservations.populate("pet").populate("owner").populate("vet");
    }
    if (typeof reservations.sort === "function") reservations = reservations.sort({ datum: 1 });
    if (typeof reservations.limit === "function") reservations = reservations.limit(50);
    const records = await reservations;
    for (const value of records) {
      const reservation = asPlainObject(value);
      const start = new Date(reservation.datum).getTime();
      if (start - nowMs < window.lower || start - nowMs > window.upper) continue;
      const id = reservationIdOf(reservation);
      const petId = reservation.ljubimac_id;
      if (![id, petId].every((item) => Number.isSafeInteger(item) && item > 0)) {
        console.error("Skipping a reservation reminder because a required reference is invalid.");
        continue;
      }
      if (auth.role === "owner") {
        const currentPet = await Pet.findOne({
          _id: petId,
          vlasnik_id: receiver.recipient_id,
          status: 1,
        }).select("_id");
        if (!currentPet) continue;
      }
      const description = `${petNameOf(reservation)} · ${displayDateTime(reservation.datum)}. Termin počinje za ${window.label}.`;
      events.push(buildEvent(
        receiver.recipient_id, auth.role, window.type, "Podsjetnik za termin",
        description, { rezervacija_id: id, ljubimac_id: petId },
        `reservation:${id}:reminder:${window.type}`
      ));
    }
  }
  return events;
}

async function findCheckupReminders(auth) {
  if (auth.role !== "owner") return [];
  const receiver = recipient(auth);
  const today = localDateKey(new Date(Date.now()));
  const tomorrowDate = new Date(`${today}T00:00:00.000Z`);
  tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
  const tomorrow = tomorrowDate.toISOString().slice(0, 10);
  const dates = [
    { key: today, label: "danas", suffix: "today" },
    { key: tomorrow, label: "sutra", suffix: "tomorrow" },
  ];
  const events = [];
  for (const item of dates) {
    const start = new Date(`${item.key}T00:00:00.000Z`);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    const examinations = await Examination.find({
      vlasnik_id: receiver.recipient_id,
      datum_naredne_kontrole: { $gte: start, $lt: end },
    }).select("pregled_id rezervacija_id ljubimac_id datum_naredne_kontrole preporuke");
    if (!examinations.length) continue;
    const pets = await Pet.find({
      ljubimac_id: { $in: examinations.map((examination) => examination.ljubimac_id) },
      vlasnik_id: receiver.recipient_id,
      status: 1,
    }).select("ljubimac_id ime");
    const petNames = new Map(pets.map((pet) => [pet.ljubimac_id, pet.ime]));
    for (const examination of examinations) {
      const examinationId = examination.pregled_id;
      const petId = examination.ljubimac_id;
      if (![examinationId, petId].every((value) => Number.isSafeInteger(value) && value > 0)) {
        console.error("Skipping a checkup reminder because a required reference is invalid.");
        continue;
      }
      const recommendation = safeText(examination.preporuke);
      events.push(buildEvent(
        receiver.recipient_id,
        "owner",
        "checkup_reminder",
        "Podsjetnik za preporučenu kontrolu",
        `${safeText(petNames.get(petId), "Ljubimac") || "Ljubimac"} · ${displayDateOnly(examination.datum_naredne_kontrole)} (${item.label}).${recommendation ? ` ${recommendation}` : ""}`,
        {
          pregled_id: examinationId,
          rezervacija_id: examination.rezervacija_id,
          ljubimac_id: petId,
        },
        `examination:${examinationId}:checkup:${item.suffix}`
      ));
    }
  }
  return events;
}

async function reconcileReminders(auth) {
  try {
    const events = await findReservationReminders(auth);
    events.push(...await findCheckupReminders(auth));
    await writeEvents(events);
  } catch (error) {
    console.error("Failed to generate notification reminders:", error.message);
  }
}

async function list(auth, filters = {}) {
  assertDatabaseReady();
  const receiver = recipient(auth);
  const filter = filters.filter === undefined ? "all" : filters.filter;
  if (!["all", "unread"].includes(filter)) throw new AppError(422, "Neispravan filter notifikacija.");
  const limit = filters.limit === undefined ? pageSizeDefault : Number(filters.limit);
  const offset = filters.offset === undefined ? 0 : Number(filters.offset);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > pageSizeMaximum
      || !Number.isSafeInteger(offset) || offset < 0 || offset > offsetMaximum) {
    throw new AppError(422, "Neispravna stranica notifikacija.");
  }
  await ensureIndexes();
  await reconcileReminders(auth);
  const query = {
    ...receiver,
    ...(filter === "unread" ? { is_read: false } : {}),
  };
  const notifications = await Notification.find(query)
    .sort({ createdAt: -1 })
    .skip(offset)
    .limit(limit)
    .lean();
  const [unreadCount, total] = await Promise.all([
    Notification.countDocuments({ ...receiver, is_read: false }),
    Notification.countDocuments(query),
  ]);
  return {
    notifications: notifications.map(serialize),
    unreadCount,
    total,
    limit,
    offset,
  };
}

async function unreadCount(auth) {
  assertDatabaseReady();
  const receiver = recipient(auth);
  await ensureIndexes();
  await reconcileReminders(auth);
  return {
    unreadCount: await Notification.countDocuments({ ...receiver, is_read: false }),
  };
}

async function markRead(id, auth) {
  assertDatabaseReady();
  const receiver = recipient(auth);
  await ensureIndexes();
  const notificationId = String(id || "");
  if (!/^[a-f\d]{24}$/i.test(notificationId)) throw notFound("Notifikacija nije pronađena.");
  const updated = await Notification.findOneAndUpdate(
    { _id: notificationId, ...receiver },
    { $set: { is_read: true, read_at: new Date(Date.now()) } },
    { new: true }
  );
  if (!updated) throw notFound("Notifikacija nije pronađena.");
  return { notification: serialize(updated) };
}

async function markAllRead(auth) {
  assertDatabaseReady();
  const receiver = recipient(auth);
  await ensureIndexes();
  const result = await Notification.updateMany(
    { ...receiver, is_read: false },
    { $set: { is_read: true, read_at: new Date(Date.now()) } }
  );
  return { modifiedCount: result.modifiedCount ?? result.nModified ?? 0 };
}

export default {
  ensureIndexes,
  onReservationCreated,
  onReservationStatusChanged,
  onExaminationCreated,
  list,
  unreadCount,
  markRead,
  markAllRead,
};
