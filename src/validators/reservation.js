
function createReservation(body) {
  const errors = {};
  if (typeof body.datum !== "string" || body.datum.length === 0) {
    errors.datum = ["Ovo polje je obavezno."];
  } else {
    const time = Date.parse(body.datum);
    if (Number.isNaN(time)) {
      errors.datum = ["Datum i vrijeme nisu u ispravnom formatu."];
    } else if (time < Date.now()) {
      errors.datum = ["Nije moguće rezervisati termin u prošlosti."];
    }
  }
  for (const field of ["veterinar_id", "ljubimac_id"]) {
    const value = body[field];
    const label = field.replaceAll("_", " ");
    if (value === undefined || value === null || value === "") {
      errors[field] = ["Ovo polje je obavezno."];
    } else if (
      !(typeof value === "number" && Number.isInteger(value)) &&
      !(typeof value === "string" && /^-?\d+$/.test(value))
    ) {
      errors[field] = ["Vrijednost mora biti pozitivan cijeli broj."];
    } else if (Number(value) <= 0) {
      errors[field] = ["Vrijednost mora biti pozitivan cijeli broj."];
    } else {
      body[field] = Number(body[field]);
    }
  }
  return errors;
}

function changeReservationStatus(body) {
  const allowed = ["PENDING", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW"];
  const status = body?.status;
  if (typeof status !== "string" || !allowed.includes(status)) {
    return { status: ["Neispravan status rezervacije."] };
  }
  if (status === "PENDING") {
    return { status: ["Nije dozvoljeno ručno vraćanje rezervacije u status Na čekanju."] };
  }
  return {};
}

export default { createReservation, changeReservationStatus };
