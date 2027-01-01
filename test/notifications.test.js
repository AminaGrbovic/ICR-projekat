import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import app from "../src/app.js";
import database from "../src/config/database.js";
import Admin from "../src/models/Admin.js";
import Examination from "../src/models/Examination.js";
import Notification from "../src/models/Notification.js";
import Pet from "../src/models/Pet.js";
import Reservation from "../src/models/Reservation.js";
import notificationService from "../src/services/notificationService.js";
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

function queryResult(value) {
  return {
    sort() { return this; },
    skip() { return this; },
    limit() { return this; },
    select() { return this; },
    populate() { return this; },
    lean() { return Promise.resolve(value); },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

test("notification index failure is logged and never escapes a successful business action", async (t) => {
  databaseReady(t);
  t.mock.method(Notification, "createIndexes", async () => {
    throw new Error("index permission denied");
  });
  const writes = t.mock.method(Notification, "updateOne", async () => ({}));
  t.mock.method(Admin, "find", async () => []);
  const log = t.mock.method(console, "error", () => {});

  await assert.doesNotReject(notificationService.onReservationCreated({
    rezervacija_id: 23,
    vlasnik_id: 5,
    veterinar_id: 14,
    ljubimac_id: 9,
    status: "PENDING",
    datum: new Date(Date.now() + 24 * 60 * 60 * 1000),
    pet: { ime: "Rex" },
  }, { role: "owner", user: { vlasnik_id: 5 } }));

  assert.equal(writes.mock.callCount(), 0);
  assert.match(log.mock.calls[0].arguments[0], /Notifications are unavailable/);
});

test("reservation notification delivery is recipient-scoped and idempotent by stable event key", async (t) => {
  databaseReady(t);
  t.mock.method(Notification, "createIndexes", async () => []);
  const writes = t.mock.method(Notification, "updateOne", async () => ({ upsertedCount: 1 }));
  t.mock.method(Admin, "find", async () => [{ admin_id: 2 }, { admin_id: 3 }]);
  const reservation = {
    rezervacija_id: 23,
    vlasnik_id: 5,
    veterinar_id: 14,
    ljubimac_id: 9,
    status: "PENDING",
    datum: new Date("2026-08-12T10:00:00.000Z"),
    pet: { ime: "Rex" },
  };

  await notificationService.onReservationCreated(reservation, { role: "owner", user: { vlasnik_id: 5 } });
  await notificationService.onReservationCreated(reservation, { role: "owner", user: { vlasnik_id: 5 } });

  const firstWrite = writes.mock.calls[0].arguments[0];
  assert.deepEqual(firstWrite, {
    recipient_role: "owner",
    recipient_id: 5,
    event_key: "reservation:23:requested:owner",
  });
  assert.equal(writes.mock.callCount(), 6);
  assert.deepEqual(
    writes.mock.calls.map((call) => call.arguments[0].event_key),
    [
      "reservation:23:requested:owner",
      "reservation:23:requested:admin:2",
      "reservation:23:requested:admin:3",
      "reservation:23:requested:owner",
      "reservation:23:requested:admin:2",
      "reservation:23:requested:admin:3",
    ]
  );
  assert.equal(writes.mock.calls[0].arguments[2].upsert, true);
});

test("veterinarian reads and acknowledges only notifications under the veterinarian identity", async (t) => {
  databaseReady(t);
  const find = t.mock.method(Notification, "find", () => queryResult([]));
  t.mock.method(Notification, "countDocuments", async () => 0);
  t.mock.method(Reservation, "find", () => queryResult([]));
  t.mock.method(Examination, "find", () => queryResult([]));
  t.mock.method(Pet, "find", () => queryResult([]));
  const findOneAndUpdate = t.mock.method(Notification, "findOneAndUpdate", async () => null);
  const auth = { role: "vet", user: { veterinar_id: 14 }, account: { veterinar_id: 14 } };

  await notificationService.list(auth, { filter: "unread", limit: "10", offset: "0" });
  assert.deepEqual(find.mock.calls[0].arguments[0], {
    recipient_role: "vet",
    recipient_id: 14,
    is_read: false,
  });
  await assert.rejects(notificationService.markRead("65b123456789012345678901", auth), (error) => error.status === 404);
  assert.deepEqual(findOneAndUpdate.mock.calls[0].arguments[0], {
    _id: "65b123456789012345678901",
    recipient_role: "vet",
    recipient_id: 14,
  });
});

test("notification model creates only its own recipient, unread, and deduplication indexes", () => {
  assert.equal(Notification.schema.options.autoIndex, false);
  assert.deepEqual(
    Notification.schema.indexes().map(([fields, options]) => ({ fields, name: options.name, unique: options.unique || false })),
    [
      { fields: { recipient_role: 1, recipient_id: 1, createdAt: -1 }, name: "notifications_recipient_created_at", unique: false },
      { fields: { recipient_role: 1, recipient_id: 1, is_read: 1, createdAt: -1 }, name: "notifications_recipient_unread_created_at", unique: false },
      { fields: { recipient_role: 1, recipient_id: 1, event_key: 1 }, name: "notifications_recipient_event_unique", unique: true },
    ]
  );
});

test("notification endpoints require the existing authenticated session", async (t) => {
  const server = app.listen(0);
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}/api/notifications`;
  const responses = await Promise.all([
    fetch(baseUrl),
    fetch(`${baseUrl}/unread-count`),
    fetch(`${baseUrl}/read-all`, { method: "PATCH" }),
    fetch(`${baseUrl}/65b123456789012345678901/read`, { method: "PATCH" }),
  ]);
  assert.deepEqual(responses.map((response) => response.status), [401, 401, 401, 401]);
  assert.deepEqual(swaggerSpec.paths["/api/notifications"].get.security[0].bearerAuth, []);
  assert.ok(swaggerSpec.paths["/api/notifications/read-all"].patch);
});

test("owner reminder generation deduplicates due checkups by their original calendar date", async (t) => {
  databaseReady(t);
  const now = Date.parse("2026-03-10T12:00:00.000Z");
  t.mock.method(Date, "now", () => now);
  t.mock.method(Reservation, "find", () => queryResult([]));
  const todayCheckup = {
    pregled_id: 31,
    rezervacija_id: 21,
    ljubimac_id: 9,
    datum_naredne_kontrole: new Date("2026-03-10T00:00:00.000Z"),
    preporuke: "Praćenje apetita.",
  };
  const tomorrowCheckup = {
    pregled_id: 32,
    rezervacija_id: 22,
    ljubimac_id: 10,
    datum_naredne_kontrole: new Date("2026-03-11T00:00:00.000Z"),
  };
  t.mock.method(Examination, "find", (query) => queryResult(
    query.datum_naredne_kontrole.$gte.toISOString().slice(0, 10) === "2026-03-10"
      ? [todayCheckup]
      : [tomorrowCheckup]
  ));
  t.mock.method(Pet, "find", () => queryResult([{ ljubimac_id: 9, ime: "Rex" }, { ljubimac_id: 10, ime: "Maza" }]));
  const writes = t.mock.method(Notification, "updateOne", async () => ({ upsertedCount: 1 }));
  t.mock.method(Notification, "countDocuments", async () => 2);

  const result = await notificationService.unreadCount({ role: "owner", user: { vlasnik_id: 5 } });

  assert.deepEqual(result, { unreadCount: 2 });
  assert.deepEqual(
    writes.mock.calls.map((call) => call.arguments[0].event_key),
    ["examination:31:checkup:today", "examination:32:checkup:tomorrow"]
  );
  assert.match(writes.mock.calls[0].arguments[1].$setOnInsert.description, /Praćenje apetita/);
  assert.doesNotMatch(writes.mock.calls[0].arguments[1].$setOnInsert.description, /\d{1,2}:\d{2}/);
});

test("reservation reminders are limited to the authenticated veterinarian and their scheduled windows", async (t) => {
  databaseReady(t);
  const now = Date.parse("2026-03-10T12:00:00.000Z");
  t.mock.method(Date, "now", () => now);
  const nearDay = {
    rezervacija_id: 41,
    vlasnik_id: 5,
    veterinar_id: 14,
    ljubimac_id: 9,
    status: "CONFIRMED",
    datum: new Date(now + 23.5 * 60 * 60 * 1000),
    pet: { ime: "Rex" },
  };
  const nearHour = {
    rezervacija_id: 42,
    vlasnik_id: 6,
    veterinar_id: 14,
    ljubimac_id: 10,
    status: "CONFIRMED",
    datum: new Date(now + 50 * 60 * 1000),
    pet: { ime: "Maza" },
  };
  const queries = [];
  t.mock.method(Reservation, "find", (query) => {
    queries.push(query);
    return queryResult(query.datum.$gte.getTime() - now > 12 * 60 * 60 * 1000 ? [nearDay] : [nearHour]);
  });
  const writes = t.mock.method(Notification, "updateOne", async () => ({ upsertedCount: 1 }));
  t.mock.method(Notification, "countDocuments", async () => 2);

  await notificationService.unreadCount({
    role: "vet",
    user: { veterinar_id: 14 },
    account: { veterinar_id: 14 },
  });

  assert.equal(queries.length, 2);
  assert.ok(queries.every((query) => query.veterinar_id === 14 && query.status === "CONFIRMED"));
  assert.deepEqual(
    writes.mock.calls.map((call) => [call.arguments[0].recipient_role, call.arguments[0].recipient_id, call.arguments[0].event_key]),
    [
      ["vet", 14, "reservation:41:reminder:reservation_reminder_24h"],
      ["vet", 14, "reservation:42:reminder:reservation_reminder_1h"],
    ]
  );
});

test("owner cancellations notify administrators, while administrator actions do not notify themselves", async (t) => {
  databaseReady(t);
  const writes = t.mock.method(Notification, "updateOne", async () => ({ upsertedCount: 1 }));
  const adminLookups = t.mock.method(Admin, "find", async () => [{ admin_id: 2 }]);
  const reservation = (id) => ({
    rezervacija_id: id,
    vlasnik_id: 5,
    veterinar_id: 14,
    ljubimac_id: 9,
    datum: new Date("2026-08-12T10:00:00.000Z"),
    pet: { ime: "Rex" },
  });

  await notificationService.onReservationStatusChanged(
    reservation(51), "CANCELLED", { role: "owner", user: { vlasnik_id: 5 } }
  );
  assert.deepEqual(
    writes.mock.calls.slice(0, 3).map((call) => [call.arguments[0].recipient_role, call.arguments[0].recipient_id]),
    [["owner", 5], ["vet", 14], ["admin", 2]]
  );
  await notificationService.onReservationStatusChanged(
    reservation(52), "CANCELLED", { role: "admin", user: { admin_id: 2 } }
  );
  assert.equal(adminLookups.mock.callCount(), 1);
  assert.deepEqual(
    writes.mock.calls.slice(3).map((call) => [call.arguments[0].recipient_role, call.arguments[0].recipient_id]),
    [["owner", 5], ["vet", 14]]
  );
});
