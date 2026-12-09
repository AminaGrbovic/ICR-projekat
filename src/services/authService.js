import bcrypt from "bcryptjs";
import Admin from "../models/Admin.js";
import Owner from "../models/Owner.js";
import errors from "../utils/errors.js";
import jwt from "../utils/jwt.js";
import shared from "./shared.js";

const { assertDatabaseReady, validationError } = errors;
const { createToken } = jwt;
const { createRecord } = shared;

async function createOwnerRecord(data) {
  assertDatabaseReady();
  const errors = {};
  const normalizedEmail = data.email.toLowerCase();
  const escapedEmail = normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (await Owner.exists({ email: new RegExp(`^${escapedEmail}$`, "i") })) {
    errors.email = ["Email adresa je već registrovana."];
  }
  if (await Owner.exists({ username: data.username })) {
    errors.username = ["Korisničko ime već postoji."];
  }
  if (Object.keys(errors).length) {
    throw validationError(errors);
  }

  const password = await bcrypt.hash(data.password, 10);
  return createRecord(Owner, "owners", "vlasnik_id", {
    ime: data.ime,
    prezime: data.prezime,
    adresa: data.adresa,
    tel: data.tel,
    email: normalizedEmail,
    username: data.username,
    password,
    status: 1,
  });
}

async function registerOwner(data) {
  const owner = await createOwnerRecord(data);
  return {
    role: "owner",
    owner: {
      vlasnik_id: owner.vlasnik_id,
      ime: owner.ime,
      prezime: owner.prezime,
      username: owner.username,
    },
    token: createToken(owner.vlasnik_id, "owner", owner.tokenVersion),
  };
}

async function createOwner(data) {
  return createOwnerRecord(data);
}

function passwordMatches(password, hash) {
  return bcrypt.compare(password, hash.replace(/^\$2y\$/, "$2b$"));
}

async function login(credentials) {
  assertDatabaseReady();
  const username = credentials.username.trim();
  const password = credentials.password;

  const admin = await Admin.findOne({ username }).select("+password");
  if (admin && (await passwordMatches(password, admin.password))) {
    return {
      role: "admin",
      admin: { admin_id: admin.admin_id, username: admin.username },
      token: createToken(admin.admin_id, "admin"),
    };
  }

  const owner = await Owner.findOne({ username, status: 1 }).select("+password");
  if (owner && (await passwordMatches(password, owner.password))) {
    return {
      role: "owner",
      owner: {
        vlasnik_id: owner.vlasnik_id,
        username: owner.username,
        ime: owner.ime,
        prezime: owner.prezime,
      },
      token: createToken(owner.vlasnik_id, "owner", owner.tokenVersion),
    };
  }
  return null;
}

async function changePassword(ownerId, data) {
  assertDatabaseReady();
  const owner = await Owner.findOne({ _id: ownerId, status: 1 }).select("+password");
  if (!owner) {
    throw new errors.AppError(404, "Nalog nije pronađen.");
  }
  const matches = await passwordMatches(data.current_password, owner.password);
  if (!matches) {
    throw new errors.AppError(403, "Trenutna lozinka nije ispravna.");
  }
  owner.password = await bcrypt.hash(data.new_password, 10);
  owner.tokenVersion = (owner.tokenVersion ?? 0) + 1;
  await owner.save();
}

export default { registerOwner, createOwner, login, changePassword };
