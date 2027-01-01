import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { once } from "node:events";
import database from "../src/config/database.js";
import Admin from "../src/models/Admin.js";
import Owner from "../src/models/Owner.js";
import Vet from "../src/models/Vet.js";
import VetAccount from "../src/models/VetAccount.js";
import Reservation from "../src/models/Reservation.js";
import authenticate from "../src/middleware/authenticate.js";
import authorize from "../src/middleware/authorize.js";
import authService from "../src/services/authService.js";
import vetAccountService from "../src/services/vetAccountService.js";
import authValidators from "../src/validators/auth.js";
import jwt from "../src/utils/jwt.js";
import app from "../src/app.js";
import swaggerSpec from "../src/config/swagger.js";
import RevokedToken from "../src/models/RevokedToken.js";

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
    select() { return this; },
    sort() { return this; },
    populate() { return this; },
    then(resolve, reject) {
      return Promise.resolve(value).then(resolve, reject);
    },
  };
}

function response() {
  return {
    status(value) { this.statusCode = value; return this; },
    json(value) { this.body = value; return this; },
  };
}

test("vet account schema has unique vet and username indexes and hides secrets", () => {
  const indexes = VetAccount.schema.indexes();
  assert.ok(indexes.some(([keys, options]) => keys.veterinar_id === 1 && options.unique));
  assert.ok(indexes.some(([keys, options]) => keys.username === 1 && options.unique));
  assert.equal(VetAccount.schema.path("passwordHash").options.select, false);
  assert.ok(authValidators.createVetAccount({ username: "ana", password: "short" }).password);
  assert.deepEqual(authValidators.createVetAccount({ username: "ana", password: "password-123" }), {});
});

test("admin account creation hashes the password and returns only safe account data", async (t) => {
  databaseReady(t);
  const vet = { veterinar_id: 7, ime: "Ana", status: 1 };
  t.mock.method(Vet, "findOne", async (query) => {
    assert.deepEqual(query, { _id: 7, status: 1 });
    return vet;
  });
  t.mock.method(Admin, "exists", async () => false);
  t.mock.method(Owner, "exists", async () => false);
  t.mock.method(VetAccount, "exists", async () => false);
  let created;
  t.mock.method(VetAccount, "create", async (values) => {
    created = values;
    return { ...values, createdAt: new Date("2026-01-01T00:00:00Z") };
  });

  const result = await vetAccountService.createAccount("7", {
    username: "ana.vet",
    password: "initial-password",
  });

  assert.equal(result.veterinar_id, 7);
  assert.equal(result.username, "ana.vet");
  assert.equal(Object.hasOwn(result, "passwordHash"), false);
  assert.equal(Object.hasOwn(result, "tokenVersion"), false);
  assert.equal(await bcrypt.compare("initial-password", created.passwordHash), true);
  assert.equal(created.tokenVersion, 0);
});

test("vet account creation rejects inactive veterinarians and duplicate account fields", async (t) => {
  databaseReady(t);
  let vet = null;
  let duplicateAccount = false;
  let duplicateUsername = false;
  let duplicateOwnerUsername = false;
  t.mock.method(Vet, "findOne", async () => vet);
  t.mock.method(Admin, "exists", async () => false);
  t.mock.method(Owner, "exists", async () => duplicateOwnerUsername);
  t.mock.method(VetAccount, "exists", async (query) => {
    return query.veterinar_id ? duplicateAccount : duplicateUsername;
  });

  await assert.rejects(
    vetAccountService.createAccount(7, { username: "ana", password: "password-123" }),
    (error) => error.status === 404,
  );
  vet = { veterinar_id: 7, status: 1 };
  duplicateAccount = true;
  await assert.rejects(
    vetAccountService.createAccount(7, { username: "ana", password: "password-123" }),
    (error) => error.status === 409,
  );

  duplicateAccount = false;
  duplicateUsername = true;
  await assert.rejects(
    vetAccountService.createAccount(7, { username: "used", password: "password-123" }),
    (error) => error.status === 409,
  );
  duplicateUsername = false;
  duplicateOwnerUsername = true;
  await assert.rejects(
    vetAccountService.createAccount(7, { username: "owner-used", password: "password-123" }),
    (error) => error.status === 409,
  );
});

test("shared login verifies veterinarian credentials and returns a versioned vet token", async (t) => {
  databaseReady(t);
  jwtSecret(t);
  const account = {
    veterinar_id: 7,
    username: "ana.vet",
    passwordHash: await bcrypt.hash("correct-password", 4),
    tokenVersion: 3,
  };
  t.mock.method(Admin, "findOne", () => queryResult(null));
  t.mock.method(Owner, "findOne", () => queryResult(null));
  t.mock.method(VetAccount, "findOne", () => queryResult(account));
  t.mock.method(Vet, "findOne", async () => ({
    veterinar_id: 7,
    ime: "Ana",
    prezime: "Anić",
    status: 1,
  }));

  const login = await authService.login({ username: "ana.vet", password: "correct-password" });
  const claims = jwt.verifyToken(login.token);
  assert.equal(login.role, "vet");
  assert.equal(claims.role, "vet");
  assert.equal(claims.sub, "7");
  assert.equal(claims.tokenVersion, 3);
  assert.equal(Object.hasOwn(login, "passwordHash"), false);
  assert.equal(await authService.login({ username: "ana.vet", password: "wrong-password" }), null);
});

test("veterinarian authentication checks account version and active catalog status", async (t) => {
  databaseReady(t);
  jwtSecret(t);
  let vet = { veterinar_id: 7, status: 1 };
  const account = { veterinar_id: 7, tokenVersion: 2, username: "ana.vet" };
  t.mock.method(VetAccount, "findOne", async () => account);
  t.mock.method(Vet, "findOne", async () => vet);
  const makeRequest = (version) => ({
    get: () => `Bearer ${jwt.createToken(7, "vet", version)}`,
  });

  const accepted = response();
  let nextCalled = false;
  await authenticate(makeRequest(2), accepted, (error) => {
    assert.equal(error, undefined);
    nextCalled = true;
  });
  assert.equal(nextCalled, true);

  const stale = response();
  await authenticate(makeRequest(1), stale, () => assert.fail("Stale token must be rejected"));
  assert.equal(stale.statusCode, 401);

  vet = null;
  const inactive = response();
  await authenticate(makeRequest(2), inactive, () => assert.fail("Inactive vet must be rejected"));
  assert.equal(inactive.statusCode, 401);
});

test("veterinarian reservation queries are scoped in Mongo and return limited data", async (t) => {
  databaseReady(t);
  let criteria;
  let populated = [];
  const reservation = {
    rezervacija_id: 21,
    veterinar_id: 7,
    datum: new Date("2027-01-15T10:00:00Z"),
    status: "CONFIRMED",
    pet: {
      ljubimac_id: 11,
      ime: "Rex",
      vrsta: "Pas",
      kategorija: "Kućni ljubimci",
      rasa: "Mješanac",
      pol: "M",
      datum_rodjenja: "2020-01-01",
      tezina: 12,
      vlasnik_id: 99,
    },
    owner: { ime: "Mila", prezime: "Test", email: "private@example.com" },
  };
  t.mock.method(Reservation, "find", (query) => {
    criteria = query;
    return {
      sort() { return this; },
      populate(path, selection) {
        populated.push({ path, selection });
        return this;
      },
      then(resolve, reject) {
        return Promise.resolve([reservation]).then(resolve, reject);
      },
    };
  });

  const result = await vetAccountService.getReservations({
    role: "vet",
    user: { veterinar_id: 7 },
    account: {},
  });
  assert.deepEqual(criteria, { veterinar_id: 7 });
  assert.deepEqual(populated.map(({ path }) => path), ["pet", "owner"]);
  assert.equal(result[0].pet.ime, "Rex");
  assert.equal(result[0].owner.ime, "Mila");
  assert.equal(Object.hasOwn(result[0].owner, "email"), false);
  assert.equal(Object.hasOwn(result[0].pet, "vlasnik_id"), false);
});

test("veterinarian password change verifies current password and increments token version", async (t) => {
  databaseReady(t);
  jwtSecret(t);
  const account = {
    veterinar_id: 7,
    passwordHash: await bcrypt.hash("old-password", 4),
    tokenVersion: 4,
    save: async () => {},
  };
  t.mock.method(Admin, "findOne", () => queryResult(null));
  t.mock.method(Owner, "findOne", () => queryResult(null));
  t.mock.method(VetAccount, "findOne", () => queryResult(account));
  t.mock.method(Vet, "findOne", async () => ({ veterinar_id: 7, status: 1 }));
  const auth = { role: "vet", user: { veterinar_id: 7 }, account: {} };

  await assert.rejects(
    vetAccountService.changePassword(auth, {
      current_password: "old-password",
      new_password: "new-password",
      confirm_password: "not-matching",
    }),
    (error) => error.status === 422,
  );
  await assert.rejects(
    vetAccountService.changePassword(auth, {
      current_password: "wrong-password",
      new_password: "new-password",
      confirm_password: "new-password",
    }),
    (error) => error.status === 403,
  );
  assert.equal(account.tokenVersion, 4);

  await vetAccountService.changePassword(auth, {
    current_password: "old-password",
    new_password: "new-password",
    confirm_password: "new-password",
  });
  assert.equal(account.tokenVersion, 5);
  assert.equal(await bcrypt.compare("new-password", account.passwordHash), true);
  assert.equal(await bcrypt.compare("old-password", account.passwordHash), false);

  const oldTokenResponse = response();
  await authenticate(
    { get: () => `Bearer ${jwt.createToken(7, "vet", 4)}` },
    oldTokenResponse,
    () => assert.fail("Old token must be invalid after password change"),
  );
  assert.equal(oldTokenResponse.statusCode, 401);

  const login = await authService.login({ username: "ana.vet", password: "new-password" });
  assert.equal(jwt.verifyToken(login.token).tokenVersion, 5);
});

test("the shared login route authenticates veterinarians and the dedicated login route is removed", async (t) => {
  databaseReady(t);
  jwtSecret(t);
  const account = {
    veterinar_id: 7,
    username: "shared.vet.login",
    passwordHash: await bcrypt.hash("correct-password", 4),
    tokenVersion: 6,
  };
  t.mock.method(Admin, "findOne", () => queryResult(null));
  t.mock.method(Owner, "findOne", () => queryResult(null));
  t.mock.method(VetAccount, "findOne", () => queryResult(account));
  t.mock.method(Vet, "findOne", async () => ({
    veterinar_id: 7, ime: "Ana", prezime: "Anić", status: 1,
  }));

  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(`${baseUrl}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "shared.vet.login", password: "correct-password" }),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.role, "vet");
  assert.equal(jwt.verifyToken(result.token).tokenVersion, 6);

  const removedRoute = await fetch(`${baseUrl}/api/vet-auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "shared.vet.login", password: "correct-password" }),
  });
  assert.equal(removedRoute.status, 404);
  assert.equal(swaggerSpec.paths["/api/vet-auth/login"], undefined);
  assert.equal(swaggerSpec.components.schemas.LoginResult.properties.role.enum.includes("vet"), true);
});

test("vet tokens cannot access owner/admin APIs but can access the vet profile route", async (t) => {
  databaseReady(t);
  jwtSecret(t);
  t.mock.method(Vet, "findOne", async () => ({
    veterinar_id: 7,
    ime: "Ana",
    prezime: "Anić",
    specijalizacija: "Kućni ljubimci",
    status: 1,
  }));
  t.mock.method(Vet, "findById", async () => ({ veterinar_id: 7, status: 1 }));
  t.mock.method(Admin, "findById", async () => ({ admin_id: 1 }));
  t.mock.method(VetAccount, "findOne", async () => ({
    veterinar_id: 7,
    username: "ana.vet",
    tokenVersion: 0,
  }));

  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const headers = { authorization: `Bearer ${jwt.createToken(7, "vet", 0)}` };

  const profileResponse = await fetch(`${baseUrl}/api/vet/me`, { headers });
  assert.equal(profileResponse.status, 200);
  const profile = await profileResponse.json();
  assert.equal(profile.veterinar_id, 7);
  assert.equal(profile.username, "ana.vet");

  const reservationsResponse = await fetch(`${baseUrl}/api/reservations`, { headers });
  assert.equal(reservationsResponse.status, 403);
  const accountResponse = await fetch(`${baseUrl}/api/vets/7/account`, { headers });
  assert.equal(accountResponse.status, 403);
  const createAccountResponse = await fetch(`${baseUrl}/api/vets/7/account`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ username: "new.vet", password: "password-123" }),
  });
  assert.equal(createAccountResponse.status, 403);
  const createReservationResponse = await fetch(`${baseUrl}/api/reservations`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(createReservationResponse.status, 403);
  const cancelReservationResponse = await fetch(`${baseUrl}/api/reservations/21`, {
    method: "DELETE",
    headers,
  });
  assert.equal(cancelReservationResponse.status, 403);
  const changeReservationResponse = await fetch(`${baseUrl}/api/reservations/21/status`, {
    method: "PATCH",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ status: "NO_SHOW" }),
  });
  assert.equal(changeReservationResponse.status, 403);

  const adminHeaders = { authorization: `Bearer ${jwt.createToken(1, "admin")}` };
  const adminAccountResponse = await fetch(`${baseUrl}/api/vets/7/account`, {
    headers: adminHeaders,
  });
  assert.equal(adminAccountResponse.status, 200);
  const accountStatus = await adminAccountResponse.json();
  assert.equal(accountStatus.hasAccount, true);
  assert.equal(Object.hasOwn(accountStatus, "tokenVersion"), false);
});

test("authorization keeps the new role out of existing owner/admin route grants", () => {
  const res = response();
  let nextCalled = false;
  authorize("owner", "admin")({ auth: { role: "vet" } }, res, () => {
    nextCalled = true;
  });
  assert.equal(res.statusCode, 403);
  assert.equal(nextCalled, false);
});
