import reservationConfig from "../config/reservation.js";

const textLimits = {
  razlog_dolaska: 500,
  nalaz: 5000,
  dijagnoza: 2000,
  simptomi_i_anamneza: 5000,
  napomene_o_terapiji: 2000,
  preporuke: 3000,
};
const prescribedMedicineFields = new Set([
  "lijek_id",
  "doza",
  "ucestalost",
  "trajanje",
  "uputstva",
]);
const protectedFields = new Set([
  "_id",
  "pregled_id",
  "ljubimac_id",
  "veterinar_id",
  "vlasnik_id",
  "evidentirao_veterinar_id",
  "datum_pregleda",
  "createdAt",
  "updatedAt",
  "status",
  "autor_id",
]);

function isCalendarDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function clinicDate(value) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: reservationConfig.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const values = Object.fromEntries(
    parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value])
  );
  return `${values.year}-${values.month}-${values.day}`;
}

function parseId(value) {
  if (typeof value === "number" && Number.isSafeInteger(value)) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) return Number(value);
  return NaN;
}

function createExamination(body = {}) {
  const fieldErrors = {};
  const addError = (field, message) => {
    fieldErrors[field] = [message];
  };
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { body: ["Podaci medicinskog pregleda nisu ispravni."] };
  }

  for (const field of protectedFields) {
    if (Object.hasOwn(body, field)) {
      addError(field, "Ovo polje određuje server.");
    }
  }

  const reservationId = parseId(body.rezervacija_id);
  if (!Number.isSafeInteger(reservationId) || reservationId <= 0) {
    addError("rezervacija_id", "Unesite ispravan identifikator rezervacije.");
  } else {
    body.rezervacija_id = reservationId;
  }

  for (const [field, maxLength] of Object.entries(textLimits)) {
    const value = body[field];
    if (["razlog_dolaska", "nalaz", "dijagnoza"].includes(field)
        && (typeof value !== "string" || value.trim() === "")) {
      addError(field, "Ovo polje je obavezno.");
    } else if (value !== undefined && value !== null && value !== ""
        && (typeof value !== "string" || value.length > maxLength)) {
      addError(field, `Polje može sadržati najviše ${maxLength} znakova.`);
    }
  }

  if (body.tezina !== undefined && body.tezina !== null && body.tezina !== "") {
    const weight = Number(body.tezina);
    if (!Number.isFinite(weight) || weight < 0.01 || weight > 1000) {
      addError("tezina", "Težina mora biti broj između 0.01 i 1000 kg.");
    } else {
      body.tezina = weight;
    }
  }

  if (body.temperatura !== undefined && body.temperatura !== null && body.temperatura !== "") {
    const temperature = Number(body.temperatura);
    if (!Number.isFinite(temperature) || temperature < 25 || temperature > 45) {
      addError("temperatura", "Temperatura mora biti broj između 25 i 45 °C.");
    } else {
      body.temperatura = temperature;
    }
  }

  if (body.datum_naredne_kontrole !== undefined
      && body.datum_naredne_kontrole !== null
      && body.datum_naredne_kontrole !== "") {
    const value = body.datum_naredne_kontrole;
    const dateOnly = typeof value === "string" && isCalendarDate(value);
    const dateTime = typeof value === "string"
      && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
      && isCalendarDate(value.slice(0, 10))
      && !Number.isNaN(Date.parse(value));
    if (!dateOnly && !dateTime) {
      addError("datum_naredne_kontrole", "Unesite ispravan datum naredne kontrole.");
    } else {
      const date = new Date(value);
      const now = Date.now();
      const today = clinicDate(new Date(now));
      if ((dateOnly && value < today) || (!dateOnly && date.getTime() < now)) {
        addError("datum_naredne_kontrole", "Datum naredne kontrole ne može biti prije pregleda.");
      } else {
        body.datum_naredne_kontrole = date;
      }
    }
  }

  if (body.lijekovi !== undefined && !Array.isArray(body.lijekovi)) {
    addError("lijekovi", "Propisani lijekovi moraju biti niz.");
  } else if (Array.isArray(body.lijekovi)) {
    if (body.lijekovi.length > 20) {
      addError("lijekovi", "Moguće je evidentirati najviše 20 lijekova po pregledu.");
    }
    body.lijekovi.forEach((medicine, index) => {
      const prefix = `lijekovi.${index}`;
      if (!medicine || typeof medicine !== "object" || Array.isArray(medicine)) {
        addError(prefix, "Podaci o lijeku nisu ispravni.");
        return;
      }
      for (const field of Object.keys(medicine)) {
        if (!prescribedMedicineFields.has(field)) {
          addError(`${prefix}.${field}`, "Ovo polje nije dozvoljeno.");
        }
      }
      const medicineId = parseId(medicine.lijek_id);
      if (!Number.isSafeInteger(medicineId) || medicineId <= 0) {
        addError(`${prefix}.lijek_id`, "Unesite ispravan identifikator lijeka.");
      } else {
        medicine.lijek_id = medicineId;
      }
      for (const field of ["doza", "ucestalost", "trajanje"]) {
        const value = medicine[field];
        if (typeof value !== "string" || value.trim() === "" || value.length > 100) {
          addError(`${prefix}.${field}`, "Polje je obavezno i može sadržati najviše 100 znakova.");
        }
      }
      if (medicine.uputstva !== undefined && medicine.uputstva !== null
          && medicine.uputstva !== ""
          && (typeof medicine.uputstva !== "string" || medicine.uputstva.length > 1000)) {
        addError(`${prefix}.uputstva`, "Uputstva mogu sadržati najviše 1000 znakova.");
      }
    });
  }

  return fieldErrors;
}

export default { createExamination };
