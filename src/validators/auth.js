
function requiredString(body, field, errors, options = {}) {
  const value = body[field];
  if (value === undefined || value === null || value === "") {
    errors[field] = ["Ovo polje je obavezno."];
  } else if (typeof value !== "string") {
    errors[field] = ["Vrijednost mora biti tekstualna."];
  } else if (value.trim().length === 0) {
    errors[field] = ["Ovo polje ne može sadržavati samo razmake."];
  } else if (options.max && value.trim().length > options.max) {
    errors[field] = [`Polje smije imati najviše ${options.max} znakova.`];
  } else if (options.min && value.length < options.min) {
    errors[field] = [`Lozinka mora imati najmanje ${options.min} znakova.`];
  }
}

function validatePasswordBytes(body, field, errors) {
  const value = body[field];
  if (typeof value === "string" && Buffer.byteLength(value, "utf8") > 72) {
    errors[field] = ["Lozinka smije imati najviše 72 UTF-8 bajta."];
  }
}

function registerOwner(body) {
  const errors = {};
  for (const field of ["ime", "prezime", "adresa", "tel", "username"]) {
    requiredString(body, field, errors, { max: 255 });
  }
  if (typeof body.tel === "string" && body.tel.trim().length > 10) {
    errors.tel = ["Broj telefona može sadržati najviše 10 karaktera."];
  } else if (typeof body.tel === "string" && body.tel.trim() && !/^\d+$/.test(body.tel.trim())) {
    errors.tel = ["Broj telefona smije sadržavati samo cifre."];
  }
  requiredString(body, "email", errors, { max: 255 });
  if (
    typeof body.email === "string" &&
    body.email.length > 0 &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)
  ) {
    errors.email = ["Unesite ispravnu email adresu."];
  }
  requiredString(body, "password", errors, { min: 8, max: 72 });
  validatePasswordBytes(body, "password", errors);
  return errors;
}

function login(body) {
  const errors = {};
  requiredString(body, "username", errors);
  requiredString(body, "password", errors, { max: 72 });
  return errors;
}

function createVetAccount(body) {
  const errors = {};
  requiredString(body, "username", errors, { max: 255 });
  requiredString(body, "password", errors, { min: 8, max: 72 });
  validatePasswordBytes(body, "password", errors);
  return errors;
}

function updateOwner(body) {
  const errors = {};
  for (const field of ["ime", "prezime", "adresa", "tel", "email", "username"]) {
    if (!Object.hasOwn(body, field)) {
      continue;
    }
    if (Object.hasOwn(body, "tel")) {
      if (typeof body.tel !== "string") {
        errors.tel = ["Vrijednost mora biti tekstualna."];
      } else if (body.tel.trim().length > 10) {
        errors.tel = ["Broj telefona može sadržati najviše 10 karaktera."];
      } else if (!/^\d+$/.test(body.tel.trim())) {
        errors.tel = ["Broj telefona smije sadržavati samo cifre."];
      }
    }
    if (typeof body[field] !== "string") {
      errors[field] = ["Vrijednost mora biti tekstualna."];
    } else if (body[field].trim().length === 0) {
      errors[field] = ["Ovo polje ne može sadržavati samo razmake."];
    } else if (body[field].trim().length > 255) {
      errors[field] = ["Polje smije imati najviše 255 znakova."];
    }
  }
  if (
    typeof body.email === "string" &&
    body.email.length > 0 &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)
  ) {
    errors.email = ["Unesite ispravnu email adresu."];
  }
  return errors;
}

function changePassword(body) {
  const errors = {};
  requiredString(body, "current_password", errors, { max: 72 });
  requiredString(body, "new_password", errors, { min: 8, max: 72 });
  requiredString(body, "confirm_password", errors, { min: 8, max: 72 });
  validatePasswordBytes(body, "new_password", errors);
  if (typeof body.new_password === "string" && typeof body.confirm_password === "string"
      && body.new_password !== body.confirm_password) {
    errors.confirm_password = ["Potvrda lozinke mora biti identična novoj lozinci."];
  }
  if (typeof body.current_password === "string" && typeof body.new_password === "string"
      && body.current_password === body.new_password) {
    errors.new_password = ["Nova lozinka mora biti različita od trenutne lozinke."];
  }
  return errors;
}

export default { registerOwner, login, createVetAccount, updateOwner, changePassword };
