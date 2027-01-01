import petCategories from "../config/petCategories.js";

function isBlank(value) {
  return typeof value !== "string" || value.trim().length === 0;
}

function requiredString(body, field, errors, label, options = {}) {
  const value = body[field];
  if (value === undefined || value === null || value === "") {
    errors[field] = ["Ovo polje je obavezno."];
  } else if (typeof value !== "string") {
    errors[field] = [`${label} mora biti tekstualna vrijednost.`];
  } else if (value.trim().length === 0) {
    errors[field] = ["Ovo polje ne može sadržavati samo razmake."];
  } else if (options.max && value.trim().length > options.max) {
    errors[field] = [`${label} smije imati najviše ${options.max} znakova.`];
  } else if (options.min && value.trim().length < options.min) {
    errors[field] = [`${label} mora imati najmanje ${options.min} znakova.`];
  }
}

function optionalString(body, field, errors, label, options = {}) {
  if (!Object.hasOwn(body, field) || body[field] === null || body[field] === "") {
    return;
  }
  if (typeof body[field] !== "string") {
    errors[field] = [`${label} mora biti tekstualna vrijednost.`];
  } else if (body[field].trim().length === 0) {
    errors[field] = ["Ovo polje ne može sadržavati samo razmake."];
  } else if (options.max && body[field].trim().length > options.max) {
    errors[field] = [`${label} smije imati najviše ${options.max} znakova.`];
  }
}

function optionalInteger(body, field, errors, label) {
  if (!Object.hasOwn(body, field) || body[field] === null || body[field] === "") {
    return;
  }
  const value = body[field];
  if (
    !(typeof value === "number" && Number.isSafeInteger(value)) &&
    !(typeof value === "string" && /^[1-9]\d*$/.test(value))
  ) {
    errors[field] = [`${label} mora biti pozitivan cijeli broj.`];
  } else {
    body[field] = Number(value);
  }
}

function optionalNumber(body, field, errors, label, options = {}) {
  if (!Object.hasOwn(body, field) || body[field] === null || body[field] === "") {
    return;
  }
  const value =
    typeof body[field] === "number"
      ? body[field]
      : typeof body[field] === "string" && body[field].trim() !== ""
        ? Number(body[field])
        : NaN;
  if (!Number.isFinite(value) || (options.positive && value <= 0)) {
    errors[field] = options.positive
      ? `${label} mora biti broj veći od nule.`
      : `${label} mora biti ispravan broj.`;
  } else if (options.min !== undefined && value < options.min) {
    errors[field] = `${label} ne može biti manje od ${options.min}.`;
  } else {
    body[field] = value;
  }
}

function optionalDate(body, field, errors, label, options = {}) {
  if (!Object.hasOwn(body, field) || body[field] === null || body[field] === "") {
    return;
  }
  if (typeof body[field] !== "string") {
    errors[field] = [`${label} mora biti datum u ispravnom formatu.`];
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body[field])) {
    errors[field] = [`Unesite ispravan datum za ${label.toLocaleLowerCase()}.`];
    return;
  }
  const [year, month, day] = body[field].split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    errors[field] = [`Unesite ispravan datum za ${label.toLocaleLowerCase()}.`];
  } else if (options.notFuture) {
    const today = new Date();
    const todayValue = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    if (body[field] > todayValue) {
      errors[field] = ["Datum rođenja ne može biti u budućnosti."];
    }
  }
}

function createPet(body) {
  const errors = {};
  requiredString(body, "ime", errors, "Ime ljubimca", { max: 255 });
  requiredString(body, "vrsta", errors, "Vrsta", { max: 255 });
  requiredString(body, "kategorija", errors, "Kategorija životinje", { max: 255 });
  if (typeof body.kategorija === "string"
      && body.kategorija.trim()
      && !petCategories.VALUES.includes(body.kategorija.trim())) {
    errors.kategorija = ["Odaberite jednu od ponuđenih kategorija životinja."];
  } else if (typeof body.vrsta === "string"
      && typeof body.kategorija === "string"
      && petCategories.VALUES.includes(body.kategorija.trim())
      && petCategories.hasKnownSpeciesMismatch(body.vrsta, body.kategorija.trim())) {
    errors.kategorija = ["Izabrana vrsta i kategorija nisu usklađene."];
  }
  optionalString(body, "rasa", errors, "Rasa", { max: 255 });
  if (!["Mužjak", "Ženka"].includes(body.pol)) {
    errors.pol = ["Odaberite pol: Mužjak ili Ženka."];
  }
  if (body.datum_rodjenja_nepoznat !== true) {
    if (!Object.hasOwn(body, "datum_rodjenja") || body.datum_rodjenja === null || body.datum_rodjenja === "") {
      errors.datum_rodjenja = ["Ovo polje je obavezno."];
    } else {
    optionalDate(body, "datum_rodjenja", errors, "Datum rođenja", { notFuture: true });
    }
  } else if (Object.hasOwn(body, "datum_rodjenja") && body.datum_rodjenja !== "") {
    errors.datum_rodjenja = ["Kada je datum rođenja nepoznat, ne unosi se vrijednost datuma."];
  }
  if (!Object.hasOwn(body, "tezina") || body.tezina === null || body.tezina === "") {
    errors.tezina = ["Ovo polje je obavezno."];
  } else {
    optionalNumber(body, "tezina", errors, "Težina", { positive: true });
  }
  if (Object.hasOwn(body, "vlasnik_id")) {
    optionalInteger(body, "vlasnik_id", errors, "Vlasnik");
  }
  return errors;
}

function updatePet(body) {
  const errors = {};
  if (Object.hasOwn(body, "ime")) requiredString(body, "ime", errors, "Ime ljubimca", { max: 255 });
  if (Object.hasOwn(body, "vrsta")) requiredString(body, "vrsta", errors, "Vrsta", { max: 255 });
  if (Object.hasOwn(body, "kategorija")) {
    requiredString(body, "kategorija", errors, "Kategorija životinje", { max: 255 });
    if (typeof body.kategorija === "string"
        && body.kategorija.trim()
        && !petCategories.VALUES.includes(body.kategorija.trim())) {
      errors.kategorija = ["Odaberite jednu od ponuđenih kategorija životinja."];
    } else if (typeof body.vrsta === "string"
        && typeof body.kategorija === "string"
        && petCategories.VALUES.includes(body.kategorija.trim())
        && petCategories.hasKnownSpeciesMismatch(body.vrsta, body.kategorija.trim())) {
      errors.kategorija = ["Izabrana vrsta i kategorija nisu usklađene."];
    }
  }
  optionalString(body, "rasa", errors, "Rasa", { max: 255 });
  if (Object.hasOwn(body, "pol") && !["Mužjak", "Ženka"].includes(body.pol)) {
    errors.pol = ["Odaberite pol: Mužjak ili Ženka."];
  }
  if (body.datum_rodjenja_nepoznat === true) {
    if (Object.hasOwn(body, "datum_rodjenja") && body.datum_rodjenja !== null && body.datum_rodjenja !== "") {
      errors.datum_rodjenja = ["Kada je datum rođenja nepoznat, ne unosi se vrijednost datuma."];
    }
  } else {
    optionalDate(body, "datum_rodjenja", errors, "Datum rođenja", { notFuture: true });
  }
  optionalNumber(body, "tezina", errors, "Težina", { positive: true });
  optionalInteger(body, "vlasnik_id", errors, "Vlasnik");
  return errors;
}

function createVet(body) {
  const errors = {};
  requiredString(body, "ime", errors, "Ime", { max: 255 });
  requiredString(body, "prezime", errors, "Prezime", { max: 255 });
  requiredString(body, "specijalizacija", errors, "Specijalizacija", { max: 255 });
  if (typeof body.specijalizacija === "string"
      && body.specijalizacija.trim()
      && !petCategories.VALUES.includes(body.specijalizacija.trim())) {
    errors.specijalizacija = ["Odaberite jednu od ponuđenih specijalizacija."];
  }
  requiredString(body, "kontakt", errors, "Kontakt", { max: 255 });
  return errors;
}

function updateVet(body) {
  const errors = {};
  if (Object.hasOwn(body, "ime")) requiredString(body, "ime", errors, "Ime", { max: 255 });
  if (Object.hasOwn(body, "prezime")) requiredString(body, "prezime", errors, "Prezime", { max: 255 });
  if (Object.hasOwn(body, "specijalizacija")) requiredString(body, "specijalizacija", errors, "Specijalizacija", { max: 255 });
  if (Object.hasOwn(body, "specijalizacija") && typeof body.specijalizacija === "string"
      && body.specijalizacija.trim()
      && !petCategories.VALUES.includes(body.specijalizacija.trim())) {
    errors.specijalizacija = ["Odaberite jednu od ponuđenih specijalizacija."];
  }
  if (Object.hasOwn(body, "kontakt")) requiredString(body, "kontakt", errors, "Kontakt", { max: 255 });
  return errors;
}

function createMedicine(body) {
  const errors = {};
  requiredString(body, "naziv", errors, "Naziv lijeka", { max: 255 });
  if (!Object.hasOwn(body, "cijena") || body.cijena === null || body.cijena === "") {
    errors.cijena = ["Ovo polje je obavezno."];
  } else {
    optionalNumber(body, "cijena", errors, "Cijena", { min: 0 });
  }
  return errors;
}

function updateMedicine(body) {
  const errors = {};
  if (Object.hasOwn(body, "naziv")) requiredString(body, "naziv", errors, "Naziv lijeka", { max: 255 });
  optionalNumber(body, "cijena", errors, "Cijena", { min: 0 });
  return errors;
}

export default {
  createPet,
  updatePet,
  createVet,
  updateVet,
  createMedicine,
  updateMedicine,
};
