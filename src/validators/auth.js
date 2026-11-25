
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

function registerOwner(body) {
  const errors = {};
  for (const field of ["ime", "prezime", "adresa", "tel", "username"]) {
    requiredString(body, field, errors, { max: 255 });
  }
  requiredString(body, "email", errors, { max: 255 });
  if (
    typeof body.email === "string" &&
    body.email.length > 0 &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)
  ) {
    errors.email = ["Unesite ispravnu email adresu."];
  }
  requiredString(body, "password", errors, { min: 6 });
  return errors;
}

function login(body) {
  const errors = {};
  requiredString(body, "username", errors);
  requiredString(body, "password", errors);
  return errors;
}

function updateOwner(body) {
  const errors = {};
  for (const field of ["ime", "prezime", "adresa", "tel", "email", "username"]) {
    if (!Object.hasOwn(body, field)) {
      continue;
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
  if (Object.hasOwn(body, "password")) {
    requiredString(body, "password", errors, { min: 6 });
  }
  return errors;
}

export default { registerOwner, login, updateOwner };
