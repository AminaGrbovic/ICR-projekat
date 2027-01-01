import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import database from "../src/config/database.js";
import Admin from "../src/models/Admin.js";
import Counter from "../src/models/Counter.js";
import Owner from "../src/models/Owner.js";
import Pet from "../src/models/Pet.js";
import Reservation from "../src/models/Reservation.js";
import Vet from "../src/models/Vet.js";
import VetAccount from "../src/models/VetAccount.js";
import authService from "../src/services/authService.js";
import adminBootstrap from "../src/services/adminBootstrap.js";
import ownerService from "../src/services/ownerService.js";
import petService from "../src/services/petService.js";
import reservationService from "../src/services/reservationService.js";
import vetService from "../src/services/vetService.js";
import usernameService from "../src/services/usernameService.js";
import authorize from "../src/middleware/authorize.js";
import authenticate from "../src/middleware/authenticate.js";
import jwt from "../src/utils/jwt.js";
import RevokedToken from "../src/models/RevokedToken.js";
import authController from "../src/controllers/authController.js";

const connection = database.mongoose.connection;

function databaseReady(t) {
  const previous = connection.readyState;
  connection.readyState = 1;
  t.mock.method(RevokedToken, "findOne", () => ({
    select: async () => null,
  }));
  t.after(() => {
    connection.readyState = previous;
  });
}

function jwtSecret(t) {
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "unit-test-only-secret";
  t.after(() => {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  });
}

function queryResult(value) {
  return {
    populate() {
      return this;
    },
    then(resolve, reject) {
      return Promise.resolve(value).then(resolve, reject);
    },
  };
}

test("owner registration stores a password hash and returns a verifiable owner token", async (t) => {
  databaseReady(t);
  jwtSecret(t);
  t.mock.method(Admin, "exists", async () => false);
  t.mock.method(Owner, "exists", async () => false);
  t.mock.method(VetAccount, "exists", async () => false);
  t.mock.method(Counter, "findOneAndUpdate", async () => ({ sequence: 12 }));
  let created;
  t.mock.method(Owner, "create", async (values) => {
    created = values;
    return { ...values, tokenVersion: 0 };
  });

  const result = await authService.registerOwner({
    ime: "Mila",
    prezime: "Test",
    adresa: "Adresa 1",
    tel: "061123456",
    email: "MILA@example.com",
    username: "mila",
    password: "password-123",
  });

  assert.equal(result.role, "owner");
  assert.equal(result.owner.vlasnik_id, 12);
  assert.equal(jwt.verifyToken(result.token).role, "owner");
  assert.equal(created.email, "mila@example.com");
  assert.notEqual(created.password, "password-123");
  assert.equal(await bcrypt.compare("password-123", created.password), true);
});

test("owner registration rejects duplicate email or username before creating a record", async (t) => {
  databaseReady(t);
  t.mock.method(Admin, "exists", async () => false);
  t.mock.method(Owner, "exists", async (query) => Boolean(query.email));
  t.mock.method(VetAccount, "exists", async () => false);
  const create = t.mock.method(Owner, "create", async () => assert.fail("Owner must not be created"));

  await assert.rejects(
    authService.createOwner({
      ime: "Mila", prezime: "Test", adresa: "Adresa", tel: "061123456",
      email: "same@example.com", username: "mila", password: "password-123",
    }),
    (error) => error.status === 422 && Boolean(error.details.email),
  );
  assert.equal(create.mock.callCount(), 0);
});

test("administrator can create an owner with a hashed password", async (t) => {
  databaseReady(t);
  t.mock.method(Admin, "exists", async () => false);
  t.mock.method(Owner, "exists", async () => false);
  t.mock.method(VetAccount, "exists", async () => false);
  t.mock.method(Counter, "findOneAndUpdate", async () => ({ sequence: 13 }));
  let created;
  t.mock.method(Owner, "create", async (values) => {
    created = values;
    return values;
  });

  const result = await authService.createOwner({
    ime: "Admin-created", prezime: "Owner", adresa: "Adresa", tel: "061123456",
    email: "owner@example.com", username: "owner", password: "password-123",
  });

  assert.equal(result.vlasnik_id, 13);
  assert.equal(await bcrypt.compare("password-123", created.password), true);
});

test("shared login authenticates all roles and rejects wrong passwords", async (t) => {
  databaseReady(t);
  jwtSecret(t);
  const adminHash = await bcrypt.hash("admin-secret", 4);
  const ownerHash = await bcrypt.hash("owner-secret", 4);
  const vetHash = await bcrypt.hash("vet-secret", 4);
  const accounts = {
    admin: { admin_id: 1, username: "admin", password: adminHash },
    owner: { vlasnik_id: 2, username: "owner", ime: "Mila", prezime: "Test", status: 1, password: ownerHash, tokenVersion: 4 },
    vet: { veterinar_id: 3, username: "vet", passwordHash: vetHash, tokenVersion: 5 },
  };
  t.mock.method(Admin, "findOne", (query) => ({
    select: async () => query.username === "admin" ? accounts.admin : null,
  }));
  t.mock.method(Owner, "findOne", (query) => ({
    select: async () => query.username === "owner" ? accounts.owner : null,
  }));
  t.mock.method(VetAccount, "findOne", (query) => ({
    select: async () => query.username === "vet" ? accounts.vet : null,
  }));
  t.mock.method(Vet, "findOne", async () => ({ veterinar_id: 3, ime: "Ana", prezime: "Test", status: 1 }));

  const adminResult = await authService.login({ username: " admin ", password: "admin-secret" });
  const ownerResult = await authService.login({ username: "owner", password: "owner-secret" });
  const vetResult = await authService.login({ username: "vet", password: "vet-secret" });
  const invalidResult = await authService.login({ username: "owner", password: "incorrect" });

  assert.equal(adminResult.role, "admin");
  assert.equal(jwt.verifyToken(adminResult.token).role, "admin");
  assert.equal(ownerResult.role, "owner");
  assert.equal(jwt.verifyToken(ownerResult.token).sub, "2");
  assert.equal(vetResult.role, "vet");
  assert.equal(jwt.verifyToken(vetResult.token).tokenVersion, 5);
  assert.equal(invalidResult, null);
});

test("shared login rejects an ambiguous username without choosing a role", async (t) => {
  databaseReady(t);
  t.mock.method(Admin, "findOne", () => ({ select: async () => ({ admin_id: 1, username: "shared" }) }));
  t.mock.method(Owner, "findOne", () => ({ select: async () => null }));
  t.mock.method(VetAccount, "findOne", () => ({ select: async () => ({ veterinar_id: 3, username: "shared" }) }));

  assert.equal(await authService.login({ username: "shared", password: "secret" }), null);
});

test("owner creation prevents usernames already used by another role", async (t) => {
  databaseReady(t);
  t.mock.method(Admin, "exists", async () => false);
  t.mock.method(Owner, "exists", async () => false);
  t.mock.method(VetAccount, "exists", async (query) => query.username === "vet-user");
  const create = t.mock.method(Owner, "create", async () => assert.fail("Owner must not be created"));

  await assert.rejects(
    authService.createOwner({
      ime: "Mila", prezime: "Test", adresa: "Adresa", tel: "061123456",
      email: "mila@example.com", username: "vet-user", password: "password-123",
    }),
    (error) => error.status === 422 && Boolean(error.details.username),
  );
  assert.equal(create.mock.callCount(), 0);
});

test("initial administrator creation refuses a username owned by another role", async (t) => {
  const previousUsername = process.env.ADMIN_USERNAME;
  const previousPassword = process.env.ADMIN_PASSWORD;
  process.env.ADMIN_USERNAME = "existing-owner";
  process.env.ADMIN_PASSWORD = "admin-password";
  t.after(() => {
    if (previousUsername === undefined) delete process.env.ADMIN_USERNAME;
    else process.env.ADMIN_USERNAME = previousUsername;
    if (previousPassword === undefined) delete process.env.ADMIN_PASSWORD;
    else process.env.ADMIN_PASSWORD = previousPassword;
  });
  t.mock.method(Admin, "exists", async () => false);
  t.mock.method(Owner, "exists", async () => true);
  t.mock.method(VetAccount, "exists", async () => false);
  const create = t.mock.method(Admin, "create", async () => assert.fail("Admin must not be created"));

  await assert.rejects(adminBootstrap.ensureInitialAdmin(), /već se koristi/);
  assert.equal(create.mock.callCount(), 0);
});

test("startup duplicate reporting lists cross-role usernames without changing accounts", async (t) => {
  t.mock.method(Admin, "distinct", async () => ["shared", "admin-only"]);
  t.mock.method(Owner, "distinct", async () => ["shared"]);
  t.mock.method(VetAccount, "distinct", async () => ["shared", "vet-only"]);
  const report = t.mock.method(console, "error", () => {});

  const duplicates = await usernameService.reportCrossRoleDuplicates();

  assert.deepEqual(duplicates, [{ username: "shared", roles: ["admin", "owner", "vet"] }]);
  assert.equal(report.mock.callCount(), 1);
  assert.match(report.mock.calls[0].arguments[0], /no accounts were changed/i);
});

test("password change invalidates old tokens and password while new credentials remain valid", async (t) => {
  databaseReady(t);
  jwtSecret(t);
  const owner = {
    vlasnik_id: 5,
    username: "mila",
    ime: "Mila",
    prezime: "Test",
    status: 1,
    password: await bcrypt.hash("old-password", 4),
    tokenVersion: 3,
    save: async () => {},
  };
  t.mock.method(Owner, "findOne", () => ({
    select: async () => owner,
    then(resolve, reject) {
      return Promise.resolve(owner).then(resolve, reject);
    },
  }));
  t.mock.method(Admin, "findOne", () => ({ select: async () => null }));
  t.mock.method(VetAccount, "findOne", () => ({ select: async () => null }));
  const previousToken = jwt.createToken(owner.vlasnik_id, "owner", owner.tokenVersion);

  await assert.rejects(
    authService.changePassword(5, {
      current_password: "wrong-password",
      new_password: "new-password",
    }),
    (error) => error.status === 403,
  );
  assert.equal(owner.tokenVersion, 3);

  await authService.changePassword(5, {
    current_password: "old-password",
    new_password: "new-password",
  });
  assert.equal(owner.tokenVersion, 4);
  assert.equal(await bcrypt.compare("new-password", owner.password), true);

  assert.equal(await authService.login({ username: "mila", password: "old-password" }), null);
  const login = await authService.login({ username: "mila", password: "new-password" });
  assert.equal(login.role, "owner");
  assert.equal(jwt.verifyToken(login.token).tokenVersion, 4);

  let oldTokenStatus;
  await authenticate(
    { get: () => `Bearer ${previousToken}` },
    { status(value) { oldTokenStatus = value; return this; }, json() { return this; } },
    (error) => { throw error; },
  );
  assert.equal(oldTokenStatus, 401);

  let authenticated;
  await authenticate(
    { get: () => `Bearer ${login.token}` },
    { status(value) { this.statusCode = value; return this; }, json(value) { this.body = value; return this; } },
    (error) => {
      assert.equal(error, undefined);
      authenticated = true;
    },
  );
  assert.equal(authenticated, true);
});

test("logout records only a token hash and confirms revocation", async (t) => {
  jwtSecret(t);
  let revokedUpdate;
  t.mock.method(RevokedToken, "findOneAndUpdate", async (filter, update) => {
    revokedUpdate = { filter, update };
    return {};
  });
  const token = jwt.createToken(9, "owner", 1);
  const req = {
    get: () => `Bearer ${token}`,
    auth: { role: "owner", user: { vlasnik_id: 9 } },
  };
  let payload;
  const res = {
    json(value) { payload = value; return this; },
  };
  await authController.logout(req, res);
  assert.equal(payload.message, "Odjava je uspješno potvrđena.");
  assert.equal(Object.hasOwn(revokedUpdate.filter, "tokenHash"), true);
  assert.match(revokedUpdate.filter.tokenHash, /^[a-f0-9]{64}$/);
  assert.equal(revokedUpdate.update.$set.tokenHash, revokedUpdate.filter.tokenHash);
  assert.ok(revokedUpdate.update.$set.expiresAt instanceof Date);
});

test("administrator cannot update an existing owner's password through owner management", async (t) => {
  databaseReady(t);
  t.mock.method(Owner, "findOne", async () => ({ _id: 5, vlasnik_id: 5 }));
  await assert.rejects(
    ownerService.update(5, { password: "new-password" }),
    (error) => error.status === 403,
  );
});

test("owner updates reject usernames already assigned to another role", async (t) => {
  databaseReady(t);
  const owner = {
    _id: 5,
    username: "mila",
    status: 1,
    save: async () => assert.fail("Owner must not be updated"),
  };
  t.mock.method(Owner, "findOne", () => ({
    then(resolve, reject) {
      return Promise.resolve(owner).then(resolve, reject);
    },
  }));
  t.mock.method(Owner, "exists", async () => false);
  t.mock.method(Admin, "exists", async () => true);
  t.mock.method(VetAccount, "exists", async () => false);

  await assert.rejects(
    ownerService.update(5, { username: "admin-name" }),
    (error) => error.status === 422 && Boolean(error.details.username),
  );
});

test("administrator pet ownership transfer requires an active owner and no unresolved reservations", async (t) => {
  databaseReady(t);
  const pet = {
    _id: 4,
    ljubimac_id: 4,
    ime: "Rex",
    vlasnik_id: 5,
    status: 1,
    save: async () => {},
  };
  t.mock.method(Pet, "findOne", async () => pet);
  let unresolved = true;
  t.mock.method(Reservation, "exists", async () => unresolved);
  await assert.rejects(
    petService.update(4, { vlasnik_id: 6 }, { role: "admin", user: { admin_id: 1 } }),
    (error) => error.status === 409,
  );

  unresolved = false;
  t.mock.method(Owner, "findOne", async () => null);
  await assert.rejects(
    petService.update(4, { vlasnik_id: 6 }, { role: "admin", user: { admin_id: 1 } }),
    (error) => error.status === 422,
  );
});

test("pet lists and lookups are scoped to the authenticated owner", async (t) => {
  databaseReady(t);
  const owner = { role: "owner", user: { vlasnik_id: 7 } };
  let listQuery;
  t.mock.method(Pet, "find", async (query) => {
    listQuery = query;
    return [];
  });
  assert.deepEqual(await petService.getAll(owner), []);
  assert.deepEqual(listQuery, { status: { $in: [0, 1] }, vlasnik_id: 7 });

  t.mock.method(Pet, "findOne", async () => ({ vlasnik_id: 8 }));
  await assert.rejects(
    petService.getById("4", owner),
    (error) => error.status === 403,
  );
});

test("administrators can reactivate archived owners, pets and veterinarians", async (t) => {
  databaseReady(t);
  const pet = { _id: 4, ljubimac_id: 4, vlasnik_id: 5, status: 0, save: async () => {} };
  const owner = { _id: 5, vlasnik_id: 5, status: 0, save: async () => {} };
  const vet = { _id: 3, veterinar_id: 3, status: 0, save: async () => {} };
  t.mock.method(Pet, "findOne", async () => pet);
  t.mock.method(Owner, "findOne", async () => owner);
  t.mock.method(Vet, "findOne", async () => vet);
  await petService.reactivate(4, { role: "admin", user: { admin_id: 1 } });
  await ownerService.reactivate(5);
  await vetService.reactivate(3);
  assert.equal(pet.status, 1);
  assert.equal(owner.status, 1);
  assert.equal(vet.status, 1);
});

test("role authorization denies owners access to admin-only actions", () => {
  let status;
  let payload;
  let nextCalled = false;
  const response = {
    status(value) { status = value; return this; },
    json(value) { payload = value; return this; },
  };

  authorize("admin")({ auth: { role: "owner" } }, response, () => { nextCalled = true; });
  assert.equal(status, 403);
  assert.equal(payload.message, "Nemate dozvolu za ovu radnju.");
  assert.equal(nextCalled, false);

  authorize("owner", "admin")({ auth: { role: "admin" } }, response, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

test("authentication rejects missing, malformed, and expired JWTs", async (t) => {
  jwtSecret(t);
  const invalidTokens = ["", "not-a-token", "eyJhbGciOiJub25lIn0.eyJyb2xlIjoiYWRtaW4ifQ."];
  const responses = [];
  for (const token of invalidTokens) {
    let status;
    const response = {
      status(value) { status = value; return this; },
      json(value) { responses.push({ status, body: value }); return this; },
    };
    const req = { get: () => token ? `Bearer ${token}` : "" };
    await authenticate(req, response, (error) => { throw error; });
  }

  const expired = (await import("jsonwebtoken")).default.sign(
    { role: "owner" }, process.env.JWT_SECRET, { subject: "1", expiresIn: -1 },
  );
  let expiredStatus;
  await authenticate(
    { get: () => `Bearer ${expired}` },
    { status(value) { expiredStatus = value; return this; }, json() { return this; } },
    (error) => { throw error; },
  );

  assert.equal(responses.length, 3);
  assert.ok(responses.every(({ status }) => status === 401));
  assert.equal(expiredStatus, 401);
});

test("authentication accepts a valid token and rejects stale owner token versions", async (t) => {
  databaseReady(t);
  jwtSecret(t);
  const owner = { vlasnik_id: 9, tokenVersion: 1 };
  t.mock.method(Owner, "findOne", async () => owner);
  const makeRequest = (version) => ({
    get: () => `Bearer ${jwt.createToken(9, "owner", version)}`,
  });
  const makeResponse = () => ({
    status(value) { this.statusCode = value; return this; },
    json(value) { this.body = value; return this; },
  });

  let authenticated;
  await authenticate(makeRequest(1), makeResponse(), (error) => {
    assert.equal(error, undefined);
    authenticated = true;
  });
  assert.equal(authenticated, true);

  const response = makeResponse();
  await authenticate(makeRequest(0), response, (error) => { throw error; });
  assert.equal(response.statusCode, 401);
});

test("revoked JWT is rejected and a normal JWT is accepted", async (t) => {
  jwtSecret(t);
  const previous = connection.readyState;
  connection.readyState = 1;
  t.after(() => { connection.readyState = previous; });
  const owner = { vlasnik_id: 9, status: 1, tokenVersion: 1 };
  t.mock.method(Owner, "findOne", async () => owner);
  const revokedToken = jwt.createToken(9, "owner", 1);
  let revoked = true;
  t.mock.method(RevokedToken, "findOne", () => ({
    select: async () => revoked ? { _id: 1 } : null,
  }));

  const makeRequest = (token) => ({ get: () => `Bearer ${token}` });
  const makeResponse = () => ({
    status(value) { this.statusCode = value; return this; },
    json(value) { this.body = value; return this; },
  });
  const revokedResponse = makeResponse();
  let revokedNextCalled = false;
  await authenticate(makeRequest(revokedToken), revokedResponse, (error) => {
    revokedNextCalled = true;
    assert.equal(error, undefined);
  });
  assert.equal(revokedResponse.statusCode, 401);
  assert.equal(revokedNextCalled, false);

  revoked = false;
  let authenticated = false;
  await authenticate(makeRequest(jwt.createToken(9, "owner", 1)), makeResponse(), (error) => {
    assert.equal(error, undefined);
    authenticated = true;
  });
  assert.equal(authenticated, true);
});

test("reservation creation rejects overlapping appointments and never persists them", async (t) => {
  databaseReady(t);
  t.mock.method(Owner, "findOneAndUpdate", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Pet, "findOne", async () => ({ vlasnik_id: 5, ljubimac_id: 8, vrsta: "Pas", kategorija: "Kućni ljubimci" }));
  t.mock.method(Owner, "findOne", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Vet, "findOne", async () => ({ veterinar_id: 3, specijalizacija: "Kućni ljubimci" }));
  const appointment = new Date("2027-01-15T10:00:00+01:00");
  t.mock.method(Reservation, "find", async () => [
    { datum: new Date(appointment.getTime() + 10 * 60 * 1000) },
  ]);
  const create = t.mock.method(Reservation, "create", async () => assert.fail("Conflict must not be saved"));

  await assert.rejects(
    reservationService.create({
      datum: appointment.toISOString(),
      ljubimac_id: 8,
      veterinar_id: 3,
    }, { role: "owner", user: { vlasnik_id: 5 } }),
    (error) => error.status === 409,
  );
  assert.equal(create.mock.callCount(), 0);
});

test("owner reservation quota is enforced and lock is released", async (t) => {
  databaseReady(t);
  t.mock.method(Owner, "findOneAndUpdate", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Owner, "updateOne", async () => ({ acknowledged: true }));
  t.mock.method(Pet, "findOne", async () => ({ vlasnik_id: 5, ljubimac_id: 8, vrsta: "Pas", kategorija: "Kućni ljubimci" }));
  t.mock.method(Owner, "findOne", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Vet, "findOne", async () => ({ veterinar_id: 3, specijalizacija: "Kućni ljubimci" }));
  let findCall = 0;
  t.mock.method(Reservation, "find", async () => {
    findCall += 1;
    if (findCall === 3) return Array.from({ length: 5 }, (_, index) => ({ _id: index + 1 }));
    return [];
  });
  await assert.rejects(
    reservationService.create({
      datum: "2027-01-15T10:00:00+01:00",
      ljubimac_id: 8,
      veterinar_id: 3,
    }, { role: "owner", user: { vlasnik_id: 5 } }),
    (error) => error.status === 409,
  );
});

test("pet reservation quota and 24-hour creation quota are enforced", async (t) => {
  databaseReady(t);
  t.mock.method(Owner, "findOneAndUpdate", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Owner, "updateOne", async () => ({ acknowledged: true }));
  t.mock.method(Pet, "findOne", async () => ({ vlasnik_id: 5, ljubimac_id: 8, vrsta: "Pas", kategorija: "Kućni ljubimci" }));
  t.mock.method(Owner, "findOne", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Vet, "findOne", async () => ({ veterinar_id: 3, specijalizacija: "Kućni ljubimci" }));
  let petCall = 0;
  let mode = "pet";
  t.mock.method(Reservation, "find", async () => {
    petCall += 1;
    if (mode === "pet" && petCall === 4) return Array.from({ length: 2 }, (_, index) => ({ _id: index + 1 }));
    if (mode === "recent" && petCall === 5) return Array.from({ length: 10 }, (_, index) => ({ _id: index + 1 }));
    return [];
  });
  await assert.rejects(
    reservationService.create({
      datum: "2027-01-15T11:00:00+01:00",
      ljubimac_id: 8,
      veterinar_id: 3,
    }, { role: "owner", user: { vlasnik_id: 5 } }),
    (error) => error.status === 409,
  );

  petCall = 0;
  mode = "recent";
  await assert.rejects(
    reservationService.create({
      datum: "2027-01-15T12:00:00+01:00",
      ljubimac_id: 8,
      veterinar_id: 3,
    }, { role: "owner", user: { vlasnik_id: 5 } }),
    (error) => error.status === 429,
  );
});

test("concurrent requests from the same owner are serialized", async (t) => {
  databaseReady(t);
  t.mock.method(Owner, "findOneAndUpdate", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Owner, "updateOne", async () => ({ acknowledged: true }));
  t.mock.method(Pet, "findOne", async () => ({ vlasnik_id: 5, ljubimac_id: 8, vrsta: "Pas", kategorija: "Kućni ljubimci" }));
  t.mock.method(Owner, "findOne", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Vet, "findOne", async () => ({ veterinar_id: 3, specijalizacija: "Kućni ljubimci" }));
  t.mock.method(Reservation, "find", async () => []);
  t.mock.method(Counter, "findOneAndUpdate", async () => ({ sequence: 92 }));
  t.mock.method(Reservation, "create", async (values) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    return { _id: values._id, ...values };
  });
  t.mock.method(Reservation, "findById", () => queryResult({ _id: 92, rezervacija_id: 92 }));
  const data = { datum: "2027-01-15T10:00:00+01:00", ljubimac_id: 8, veterinar_id: 3 };
  const auth = { role: "owner", user: { vlasnik_id: 5 } };
  const first = reservationService.create(data, auth);
  await Promise.resolve();
  await assert.rejects(reservationService.create(data, auth), (error) => error.status === 409);
  await first;
});

test("failed MongoDB reservation lock returns 503 and creates no reservation", async (t) => {
  databaseReady(t);
  t.mock.method(Pet, "findOne", async () => ({ vlasnik_id: 5, ljubimac_id: 8, vrsta: "Pas", kategorija: "Kućni ljubimci" }));
  t.mock.method(Owner, "findOne", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Owner, "findOneAndUpdate", async () => { throw new Error("Mongo lock unavailable"); });
  const create = t.mock.method(Reservation, "create", async () => assert.fail("Reservation must not be created"));
  await assert.rejects(
    reservationService.create({
      datum: "2027-01-15T10:00:00+01:00",
      ljubimac_id: 8,
      veterinar_id: 3,
    }, { role: "owner", user: { vlasnik_id: 5 } }),
    (error) => error.status === 503,
  );
  assert.equal(create.mock.callCount(), 0);
});

test("reservation creation persists a valid appointment and rejects times outside clinic hours", async (t) => {
  databaseReady(t);
  t.mock.method(Owner, "findOneAndUpdate", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Pet, "findOne", async () => ({ vlasnik_id: 5, ljubimac_id: 8, vrsta: "Pas", kategorija: "Kućni ljubimci" }));
  t.mock.method(Owner, "findOne", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Vet, "findOne", async () => ({ veterinar_id: 3, specijalizacija: "Kućni ljubimci" }));
  t.mock.method(Reservation, "find", async () => []);
  t.mock.method(Counter, "findOneAndUpdate", async () => ({ sequence: 91 }));
  let created;
  t.mock.method(Reservation, "create", async (values) => {
    created = { _id: values._id, ...values };
    return created;
  });
  t.mock.method(Reservation, "findById", () => queryResult(created));
  const auth = { role: "owner", user: { vlasnik_id: 5 } };
  const validDate = new Date("2027-01-15T10:00:00+01:00");

  const result = await reservationService.create({
    datum: validDate.toISOString(),
    ljubimac_id: 8,
    veterinar_id: 3,
  }, auth);

  assert.equal(result._id, 91);
  assert.equal(result.vlasnik_id, 5);
  assert.equal(result.ljubimac_id, 8);
  assert.equal(result.veterinar_id, 3);

  await assert.rejects(
    reservationService.create({
      datum: "2027-01-15T17:00:00+01:00",
      ljubimac_id: 8,
      veterinar_id: 3,
    }, auth),
    (error) => error.status === 422,
  );
});

test("reservation rejects unknown categories and mismatched veterinarian specialization", async (t) => {
  databaseReady(t);
  t.mock.method(Owner, "findOneAndUpdate", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Owner, "findOne", async () => ({ vlasnik_id: 5 }));
  let pet = { vlasnik_id: 5, ljubimac_id: 8, vrsta: "Nepoznata vrsta" };
  let vet = { veterinar_id: 3, specijalizacija: "Kućni ljubimci" };
  t.mock.method(Pet, "findOne", async () => pet);
  t.mock.method(Vet, "findOne", async () => vet);

  await assert.rejects(
    reservationService.create({
      datum: "2027-01-15T10:00:00+01:00",
      ljubimac_id: 8,
      veterinar_id: 3,
    }, { role: "owner", user: { vlasnik_id: 5 } }),
    (error) => error.status === 422
      && error.message === "Potrebno je dopuniti kategoriju ljubimca prije zakazivanja termina.",
  );

  pet = { vlasnik_id: 5, ljubimac_id: 8, vrsta: "Pas", kategorija: "Kućni ljubimci" };
  vet = { veterinar_id: 3, specijalizacija: "Egzotični ljubimci" };
  await assert.rejects(
    reservationService.create({
      datum: "2027-01-15T10:00:00+01:00",
      ljubimac_id: 8,
      veterinar_id: 3,
    }, { role: "owner", user: { vlasnik_id: 5 } }),
    (error) => error.status === 422
      && error.message === "Odabrani veterinar nije specijalizovan za ovu kategoriju životinja.",
  );
});

test("a pet cannot have overlapping appointments with another veterinarian", async (t) => {
  databaseReady(t);
  t.mock.method(Owner, "findOneAndUpdate", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Pet, "findOne", async () => ({ vlasnik_id: 5, ljubimac_id: 8, vrsta: "Pas", kategorija: "Kućni ljubimci" }));
  t.mock.method(Owner, "findOne", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Vet, "findOne", async () => ({ veterinar_id: 4, specijalizacija: "Kućni ljubimci" }));
  const appointment = new Date("2027-01-15T10:00:00+01:00");
  let queryCount = 0;
  t.mock.method(Reservation, "find", async () => {
    queryCount += 1;
    return queryCount === 1 ? [] : [{ datum: appointment }];
  });
  const create = t.mock.method(Reservation, "create", async () => assert.fail("Conflict must not be saved"));

  await assert.rejects(
    reservationService.create({
      datum: appointment.toISOString(),
      ljubimac_id: 8,
      veterinar_id: 4,
    }, { role: "owner", user: { vlasnik_id: 5 } }),
    (error) => error.status === 409,
  );
  assert.equal(queryCount, 2);
  assert.equal(create.mock.callCount(), 0);
});

test("reservation availability returns occupied timestamps for an active vet", async (t) => {
  databaseReady(t);
  t.mock.method(Vet, "findOne", async () => ({ veterinar_id: 3 }));
  const occupiedDate = new Date("2027-01-15T09:30:00Z");
  const select = t.mock.method(Reservation, "find", () => ({
    select: async () => [{ datum: occupiedDate }],
  }));

  const availability = await reservationService.availability(3, "2027-01-15", {
    role: "owner",
    user: { vlasnik_id: 5 },
  });

  assert.deepEqual(availability, {
    veterinar_id: 3,
    datum: "2027-01-15",
    zauzeti_termini: [occupiedDate.toISOString()],
  });
  assert.equal(select.mock.callCount(), 1);
});

test("owners create pending reservations and admins create confirmed reservations", async (t) => {
  databaseReady(t);
  t.mock.method(Owner, "findOneAndUpdate", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Pet, "findOne", async () => ({ vlasnik_id: 5, ljubimac_id: 8, vrsta: "Pas", kategorija: "Kućni ljubimci" }));
  t.mock.method(Owner, "findOne", async () => ({ vlasnik_id: 5 }));
  t.mock.method(Vet, "findOne", async () => ({ veterinar_id: 3, specijalizacija: "Kućni ljubimci" }));
  t.mock.method(Reservation, "find", async () => []);
  t.mock.method(Counter, "findOneAndUpdate", async () => ({ sequence: 92 }));
  let ownerCreated;
  t.mock.method(Reservation, "create", async (values) => {
    ownerCreated = { _id: values._id, ...values };
    return ownerCreated;
  });
  t.mock.method(Reservation, "findById", () => queryResult(ownerCreated));

  const ownerResult = await reservationService.create({
    datum: "2027-01-15T10:00:00+01:00",
    ljubimac_id: 8,
    veterinar_id: 3,
  }, { role: "owner", user: { vlasnik_id: 5 } });
  assert.equal(ownerResult.status, "PENDING");

  const adminResult = await reservationService.create({
    datum: "2027-01-16T10:00:00+01:00",
    ljubimac_id: 8,
    veterinar_id: 3,
  }, { role: "admin", user: { admin_id: 1 } });
  assert.equal(adminResult.status, "CONFIRMED");
});

test("reservation cancellation preserves the document and releases active status", async (t) => {
  databaseReady(t);
  const reservation = {
    _id: 25,
    rezervacija_id: 25,
    vlasnik_id: 5,
    status: "CONFIRMED",
    datum: new Date("2099-01-15T10:00:00+01:00"),
  };
  t.mock.method(Reservation, "findById", async () => reservation);
  let update;
  t.mock.method(Reservation, "findOneAndUpdate", async (query, values) => {
    update = { query, values };
    return { ...reservation, ...values.$set };
  });

  const result = await reservationService.changeStatus(
    "25",
    "CANCELLED",
    { role: "owner", user: { vlasnik_id: 5 } }
  );
  assert.equal(result.status, "CANCELLED");
  assert.equal(update.values.$set.cancelledByRole, "owner");
});

test("owner cannot confirm or change another owner's reservation", async (t) => {
  databaseReady(t);
  t.mock.method(Reservation, "findById", async () => ({
    _id: 26,
    rezervacija_id: 26,
    vlasnik_id: 5,
    status: "PENDING",
    datum: new Date("2099-01-15T10:00:00+01:00"),
  }));

  await assert.rejects(
    reservationService.changeStatus("26", "CONFIRMED", { role: "owner", user: { vlasnik_id: 5 } }),
    (error) => error.status === 409
  );
  await assert.rejects(
    reservationService.changeStatus("26", "CANCELLED", { role: "owner", user: { vlasnik_id: 7 } }),
    (error) => error.status === 403
  );
});

test("decimal pet weight and real calendar dates are validated without rounding", async () => {
  const validators = (await import("../src/validators/entities.js")).default;
  const valid = { ime: "Mila", vrsta: "Pas", kategorija: "Kućni ljubimci", rasa: "Mješanac", pol: "Ženka", datum_rodjenja: "2020-02-29", tezina: "4.75" };
  assert.deepEqual(validators.createPet(valid), {});
  assert.equal(valid.tezina, 4.75);

  const invalidDate = { ...valid, datum_rodjenja: "2023-02-29" };
  assert.ok(validators.createPet(invalidDate).datum_rodjenja);
  const invalidDecimal = { ...valid, tezina: "NaN" };
  assert.ok(validators.createPet(invalidDecimal).tezina);
});

test("pet creation accepts an omitted breed", async (t) => {
  databaseReady(t);
  t.mock.method(Counter, "findOneAndUpdate", async () => ({ sequence: 44 }));
  let created;
  t.mock.method(Pet, "create", async (values) => {
    created = values;
    return values;
  });

  const result = await petService.create({
    ime: "Mila",
    vrsta: "Pas",
    kategorija: "Kućni ljubimci",
    pol: "Ženka",
    datum_rodjenja: "2020-02-29",
    tezina: 4.75,
  }, { role: "owner", user: { vlasnik_id: 7 } });

  assert.equal(result.ime, "Mila");
  assert.equal(Object.hasOwn(created, "rasa"), false);
});
