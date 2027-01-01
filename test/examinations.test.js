import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import app from "../src/app.js";
import database from "../src/config/database.js";
import Counter from "../src/models/Counter.js";
import Examination from "../src/models/Examination.js";
import Medicine from "../src/models/Medicine.js";
import Owner from "../src/models/Owner.js";
import Pet from "../src/models/Pet.js";
import Reservation from "../src/models/Reservation.js";
import Vet from "../src/models/Vet.js";
import VetAccount from "../src/models/VetAccount.js";
import examinationService from "../src/services/examinationService.js";
import examinationValidator from "../src/validators/examination.js";
import swaggerSpec from "../src/config/swagger.js";
import jwt from "../src/utils/jwt.js";
import RevokedToken from "../src/models/RevokedToken.js";

const connection = database.mongoose.connection;
const appointmentTime = Date.parse("2026-08-12T10:00:00.000Z");
const vetAuth = {
  role: "vet",
  user: { veterinar_id: 14, status: 1 },
  account: { veterinar_id: 14 },
};
const baseInput = () => ({
  rezervacija_id: 81,
  razlog_dolaska: "Preventivni pregled",
  nalaz: "Opšte stanje uredno.",
  dijagnoza: "Rutinski pregled.",
});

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

function queryResult(value) {
  return {
    select() { return this; },
    sort() { return this; },
    session() { return this; },
    then(resolve, reject) {
      return Promise.resolve(value).then(resolve, reject);
    },
  };
}

function setupCreation(t, reservation, options = {}) {
  databaseReady(t);
  const state = {
    committed: false,
    aborted: false,
    ended: false,
    stagedRecords: [],
    persistedRecords: [],
    reservationStatus: reservation.status ?? "CONFIRMED",
    statusUpdate: null,
  };
  const session = {
    async withTransaction(callback) {
      try {
        await callback();
        state.committed = true;
        state.persistedRecords.push(...state.stagedRecords);
        if (state.statusUpdate) state.reservationStatus = state.statusUpdate.$set.status;
      } catch (error) {
        state.aborted = true;
        state.stagedRecords = [];
        state.statusUpdate = null;
        throw error;
      }
    },
    async endSession() {
      state.ended = true;
    },
  };
  t.mock.method(database.mongoose, "startSession", async () => session);
  t.mock.method(Examination, "createIndexes", async () => []);
  t.mock.method(Reservation, "findOne", async () => reservation);
  t.mock.method(Examination, "findOne", async () => options.existing ?? null);
  t.mock.method(Counter, "findOneAndUpdate", async () => ({ sequence: 991 }));
  t.mock.method(Examination, "create", async ([record]) => {
    state.stagedRecords.push(record);
    return [{ ...record, createdAt: new Date(appointmentTime), updatedAt: new Date(appointmentTime) }];
  });
  t.mock.method(Reservation, "findOneAndUpdate", async (_query, update) => {
    state.statusUpdate = update;
    return options.failStatusUpdate ? null : { status: update.$set.status };
  });
  t.mock.method(Pet, "find", async () => []);
  t.mock.method(Vet, "find", async () => []);
  t.mock.method(Owner, "find", async () => []);
  const now = options.now ?? appointmentTime;
  t.mock.method(Date, "now", () => now);
  return state;
}

function reservation(overrides = {}) {
  return {
    _id: 81,
    rezervacija_id: 81,
    datum: new Date(appointmentTime),
    vlasnik_id: 5,
    ljubimac_id: 9,
    veterinar_id: 14,
    status: "CONFIRMED",
    ...overrides,
  };
}

test("examination validation rejects blank required fields and forged server-owned fields", () => {
  const missing = examinationValidator.createExamination({
    ...baseInput(),
    nalaz: "   ",
    pregled_id: 999,
  });
  assert.ok(missing.nalaz);
  assert.ok(missing.pregled_id);

  const valid = {
    ...baseInput(),
    tezina: "4.75",
    temperatura: "38.4",
    lijekovi: [{ lijek_id: 7, doza: "1 ml", ucestalost: "2 puta dnevno", trajanje: "5 dana" }],
  };
  assert.deepEqual(examinationValidator.createExamination(valid), {});
  assert.equal(valid.tezina, 4.75);
  assert.equal(valid.temperatura, 38.4);
});

test("examination validation requires complete prescribed medicine instructions", () => {
  const errors = examinationValidator.createExamination({
    ...baseInput(),
    lijekovi: [{ lijek_id: 7, doza: "1 ml", ucestalost: "", trajanje: "5 dana" }],
  });
  assert.ok(errors["lijekovi.0.ucestalost"]);
});

test("a confirmed appointment can be recorded exactly at its start and completes atomically", async (t) => {
  const state = setupCreation(t, reservation());
  const result = await examinationService.create(baseInput(), vetAuth);

  assert.equal(result.pregled_id, 991);
  assert.equal(result.rezervacija_id, 81);
  assert.equal(result.ljubimac_id, 9);
  assert.equal(result.veterinar_id, 14);
  assert.equal(result.vlasnik_id, 5);
  assert.equal(result.evidentirao_veterinar_id, 14);
  assert.equal(result.datum_pregleda.getTime(), appointmentTime);
  assert.equal(state.committed, true);
  assert.equal(state.ended, true);
  assert.equal(state.reservationStatus, "COMPLETED");
  assert.equal(state.statusUpdate.$set.statusChangedByRole, "vet");
  assert.equal(state.statusUpdate.$set.statusChangedById, 14);
});

test("a preventive examination without medication is saved with an empty prescription list", async (t) => {
  const state = setupCreation(t, reservation());
  await examinationService.create(baseInput(), vetAuth);

  assert.deepEqual(state.persistedRecords[0].lijekovi, []);
});

test("prescribed medicines are verified and historical names are snapshotted for multiple medicines", async (t) => {
  const state = setupCreation(t, reservation());
  t.mock.method(Medicine, "find", () => queryResult([
    { _id: 3, lijek_id: 3, naziv: "Lijek A" },
    { _id: 4, lijek_id: 4, naziv: "Lijek B" },
  ]));
  const input = {
    ...baseInput(),
    lijekovi: [
      { lijek_id: 3, naziv_lijeka: "lažno ime", doza: "2 ml", ucestalost: "Dnevno", trajanje: "3 dana" },
      { lijek_id: 4, doza: "1 tableta", ucestalost: "Ujutro", trajanje: "7 dana", uputstva: "Uz obrok" },
    ],
  };
  delete input.lijekovi[0].naziv_lijeka;

  await examinationService.create(input, vetAuth);

  assert.deepEqual(state.persistedRecords[0].lijekovi, [
    { lijek_id: 3, naziv_lijeka: "Lijek A", doza: "2 ml", ucestalost: "Dnevno", trajanje: "3 dana" },
    { lijek_id: 4, naziv_lijeka: "Lijek B", doza: "1 tableta", ucestalost: "Ujutro", trajanje: "7 dana", uputstva: "Uz obrok" },
  ]);
});

test("a missing catalogue medicine aborts the transaction without completing the reservation", async (t) => {
  const state = setupCreation(t, reservation());
  t.mock.method(Medicine, "find", () => queryResult([]));

  await assert.rejects(
    examinationService.create({
      ...baseInput(),
      lijekovi: [{ lijek_id: 404, doza: "1 ml", ucestalost: "Dnevno", trajanje: "2 dana" }],
    }, vetAuth),
    (error) => error.status === 422 && /nije dostupan/.test(error.message),
  );
  assert.equal(state.aborted, true);
  assert.equal(state.persistedRecords.length, 0);
  assert.equal(state.reservationStatus, "CONFIRMED");
});

test("an existing reservation examination is rejected", async (t) => {
  const existingState = setupCreation(t, reservation(), { existing: { pregled_id: 55 } });
  await assert.rejects(
    examinationService.create(baseInput(), vetAuth),
    (error) => error.status === 409 && /već postoji/.test(error.message),
  );
  assert.equal(existingState.persistedRecords.length, 0);
});

test("unique-index races are mapped to a conflict", async (t) => {
  const racingState = setupCreation(t, reservation());
  t.mock.method(Examination, "create", async () => {
    const error = new Error("duplicate key");
    error.code = 11000;
    throw error;
  });
  await assert.rejects(
    examinationService.create(baseInput(), vetAuth),
    (error) => error.status === 409 && /već postoji/.test(error.message),
  );
  assert.equal(racingState.reservationStatus, "CONFIRMED");
});

test("appointments before start and disallowed statuses are rejected", async (t) => {
  const state = setupCreation(
    t,
    reservation({ datum: new Date(appointmentTime + 1) }),
    { now: appointmentTime }
  );
  await assert.rejects(
    examinationService.create(baseInput(), vetAuth),
    (error) => error.status === 409 && /prije zakazanog vremena/.test(error.message),
  );
  assert.equal(state.persistedRecords.length, 0);
});

test("pending, cancelled, no-show and another veterinarian's appointments cannot be recorded", async (t) => {
  const current = reservation({ status: "PENDING" });
  setupCreation(t, current);

  for (const [status, message] of [
    ["PENDING", /nepotvrđen/],
    ["CANCELLED", /otkazani/],
    ["NO_SHOW", /nedolaskom/],
  ]) {
    current.status = status;
    await assert.rejects(
      examinationService.create(baseInput(), vetAuth),
      (error) => error.status === 409 && message.test(error.message),
    );
  }
  current.veterinar_id = 15;
  await assert.rejects(
    examinationService.create(baseInput(), vetAuth),
    (error) => error.status === 403,
  );
});

test("a previously completed appointment allows a later examination without changing its status history", async (t) => {
  const state = setupCreation(t, reservation({ status: "COMPLETED" }));
  await examinationService.create(baseInput(), vetAuth);

  assert.equal(state.committed, true);
  assert.equal(state.reservationStatus, "COMPLETED");
  assert.equal(state.statusUpdate, null);
});

test("a failed reservation status update aborts the examination transaction", async (t) => {
  const state = setupCreation(t, reservation(), { failStatusUpdate: true });

  await assert.rejects(
    examinationService.create(baseInput(), vetAuth),
    (error) => error.status === 409 && /promijenio tokom/.test(error.message),
  );
  assert.equal(state.aborted, true);
  assert.equal(state.committed, false);
  assert.equal(state.persistedRecords.length, 0);
  assert.equal(state.reservationStatus, "CONFIRMED");
});

test("an unsupported MongoDB transaction fails without a non-atomic fallback", async (t) => {
  databaseReady(t);
  t.mock.method(Examination, "createIndexes", async () => []);
  let ended = false;
  t.mock.method(database.mongoose, "startSession", async () => ({
    async withTransaction() {
      throw new Error("Transactions are not supported by this MongoDB deployment.");
    },
    async endSession() {
      ended = true;
    },
  }));
  const create = t.mock.method(Examination, "create", async () => {
    assert.fail("A non-transactional examination write must not run.");
  });

  await assert.rejects(
    examinationService.create(baseInput(), vetAuth),
    /Transactions are not supported/,
  );
  assert.equal(ended, true);
  assert.equal(create.mock.callCount(), 0);
});

test("an owner cannot read another owner's pet history", async (t) => {
  databaseReady(t);
  t.mock.method(Pet, "findById", async () => ({ ljubimac_id: 9, vlasnik_id: 6 }));

  await assert.rejects(
    examinationService.getPetHistory(9, { role: "owner", user: { vlasnik_id: 5 } }),
    (error) => error.status === 403 && /zdravstvenom kartonu/.test(error.message),
  );
});

test("an owner can read only their pet history even when adding a veterinarian filter", async (t) => {
  databaseReady(t);
  t.mock.method(Pet, "findById", async () => ({ ljubimac_id: 9, vlasnik_id: 5 }));
  t.mock.method(Pet, "findOne", async () => ({ ljubimac_id: 9, vlasnik_id: 5 }));
  let examinationQuery;
  t.mock.method(Examination, "find", (query) => {
    examinationQuery = query;
    return queryResult([]);
  });

  await examinationService.getPetHistory(
    9,
    { role: "owner", user: { vlasnik_id: 5 } },
    { veterinar_id: "999" }
  );
  assert.deepEqual(examinationQuery, { ljubimac_id: 9 });
});

test("a veterinarian needs a confirmed current or upcoming appointment to access pet history", async (t) => {
  databaseReady(t);
  t.mock.method(Pet, "findById", async () => ({ ljubimac_id: 9, vlasnik_id: 5 }));
  const exists = t.mock.method(Reservation, "exists", async () => false);

  await assert.rejects(
    examinationService.getPetHistory(9, vetAuth),
    (error) => error.status === 403,
  );
  assert.equal(exists.mock.calls[0].arguments[0].veterinar_id, 14);
  assert.deepEqual(exists.mock.calls[0].arguments[0].$or[0], { status: "CONFIRMED" });
});

test("veterinarian medicine selection returns only catalogue IDs and names", async (t) => {
  databaseReady(t);
  t.mock.method(Medicine, "find", () => queryResult([
    { _id: 2, lijek_id: 2, naziv: "Lijek", cijena: 99 },
  ]));
  const result = await examinationService.getMedicines(vetAuth);
  assert.deepEqual(result, [{ lijek_id: 2, naziv: "Lijek" }]);
});

test("role-scoped lists force the veterinarian identity and allow administrators to filter by veterinarian", async (t) => {
  databaseReady(t);
  const queries = [];
  t.mock.method(Examination, "find", (query) => {
    queries.push(query);
    return queryResult([]);
  });

  await examinationService.getAll(vetAuth, { veterinar_id: "999" });
  await examinationService.getAll({ role: "admin", user: { admin_id: 1 } }, { veterinar_id: "14" });

  assert.deepEqual(queries[0], { evidentirao_veterinar_id: 14 });
  assert.deepEqual(queries[1], { veterinar_id: 14 });
});

test("Swagger documents examination access, immutable records and medicine selection", () => {
  assert.ok(swaggerSpec.paths["/api/examinations"].post);
  assert.ok(swaggerSpec.paths["/api/pets/{id}/examinations"].get);
  assert.ok(swaggerSpec.paths["/api/vet/medicines"].get);
  assert.ok(swaggerSpec.components.schemas.Examination);
  assert.ok(swaggerSpec.components.schemas.PrescribedMedicineInput);
});

test("the examination model disables automatic indexes and declares required history indexes", () => {
  const indexes = Examination.schema.indexes();
  const reservationIndex = indexes.find(([keys]) => keys.rezervacija_id);
  assert.equal(Examination.schema.options.autoIndex, false);
  assert.equal(reservationIndex[1].unique, true);
  assert.ok(indexes.some(([keys]) => keys.ljubimac_id && keys.datum_pregleda));
  assert.ok(indexes.some(([keys]) => keys.veterinar_id && keys.datum_pregleda));
});

test("examination routes require authentication and the API exposes no edit or delete service", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const [list, history, medicines] = await Promise.all([
    fetch(`${baseUrl}/api/examinations`),
    fetch(`${baseUrl}/api/pets/9/examinations`),
    fetch(`${baseUrl}/api/vet/medicines`),
  ]);
  assert.deepEqual([list.status, history.status, medicines.status], [401, 401, 401]);
  assert.equal(examinationService.update, undefined);
  assert.equal(examinationService.remove, undefined);
});

test("veterinarians can read minimal medicine options but cannot manage the catalogue", async (t) => {
  databaseReady(t);
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "examination-route-test-secret";
  t.after(() => {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  });
  t.mock.method(VetAccount, "findOne", async () => ({ veterinar_id: 14, tokenVersion: 0 }));
  t.mock.method(Vet, "findOne", async () => ({ veterinar_id: 14, status: 1 }));
  t.mock.method(Medicine, "find", () => queryResult([]));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const headers = { authorization: `Bearer ${jwt.createToken(14, "vet", 0)}` };

  const [catalogRead, catalogCreate, vetOptions] = await Promise.all([
    fetch(`${baseUrl}/api/medicine`, { headers }),
    fetch(`${baseUrl}/api/medicine`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ naziv: "Test", cijena: 1 }),
    }),
    fetch(`${baseUrl}/api/vet/medicines`, { headers }),
  ]);
  assert.equal(catalogRead.status, 403);
  assert.equal(catalogCreate.status, 403);
  assert.equal(vetOptions.status, 200);
  assert.deepEqual(await vetOptions.json(), []);
});
