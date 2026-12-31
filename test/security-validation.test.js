import test from "node:test";
import assert from "node:assert/strict";
import authValidators from "../src/validators/auth.js";
import entityValidators from "../src/validators/entities.js";
import reservationValidator from "../src/validators/reservation.js";
import jwt from "../src/utils/jwt.js";

test("phone accepts 10 characters and rejects 11", () => {
  const short = authValidators.registerOwner({
    ime: "A", prezime: "B", adresa: "C", tel: "061123456",
    username: "a", email: "a@example.com", password: "12345678",
  });
  assert.equal(short.tel, undefined);

  const update = authValidators.updateOwner({ tel: "06112345678" });
  assert.equal(update.tel[0], "Broj telefona može sadržati najviše 10 karaktera.");
});

test("owner registration requires an initial password of at least 8 characters", () => {
  const input = {
    ime: "A", prezime: "B", adresa: "C", tel: "061123456",
    username: "a", email: "a@example.com", password: "1234567",
  };
  assert.ok(authValidators.registerOwner(input).password);
  input.password = "12345678";
  assert.equal(authValidators.registerOwner(input).password, undefined);
});

test("phone preserves leading zero and accepts flexible text", () => {
  const body = { tel: "061/123-45" };
  const errors = authValidators.updateOwner(body);
  assert.equal(errors.tel, undefined);
  assert.equal(body.tel, "061/123-45");
});

test("medicine requires name and non-negative valid price", () => {
  assert.ok(entityValidators.createMedicine({ naziv: "   ", cijena: -1 }).naziv);
  assert.ok(entityValidators.createMedicine({ naziv: "Med", cijena: -1 }).cijena);
  assert.equal(entityValidators.createMedicine({ naziv: "Med", cijena: 10 }).cijena, undefined);
  assert.equal(entityValidators.createMedicine({ naziv: "Med", cijena: 0 }).cijena, undefined);
  assert.equal(entityValidators.createMedicine({ naziv: "Med", cijena: 0.50 }).cijena, undefined);
  assert.ok(entityValidators.createMedicine({ naziv: "Med", cijena: "" }).cijena);
  assert.ok(entityValidators.createMedicine({ naziv: "Med", cijena: "NaN" }).cijena);
});

test("pet requires all protected fields except optional breed", () => {
  const errors = entityValidators.createPet({
    ime: "Mila", vrsta: "Pas", kategorija: "Kućni ljubimci", pol: "", datum_rodjenja: "2099-01-01", tezina: -2,
  });
  assert.equal(errors.rasa, undefined);
  assert.ok(errors.pol);
  assert.ok(errors.datum_rodjenja);
  assert.ok(errors.tezina);
});

test("pet category accepts supported values and rejects unknown or mismatched combinations", () => {
  const base = {
    ime: "Mila", vrsta: "Pas", kategorija: "Kućni ljubimci",
    rasa: "Mješanac", pol: "Ž", datum_rodjenja: "2020-02-29", tezina: "4.75",
  };
  assert.equal(entityValidators.createPet(base).kategorija, undefined);
  assert.ok(entityValidators.createPet({ ...base, kategorija: "Nepoznata" }).kategorija);
  assert.ok(entityValidators.createPet({ ...base, kategorija: "Egzotični ljubimci" }).kategorija);
  assert.ok(entityValidators.createPet({ ...base, vrsta: "Papagaj", kategorija: "Kućni ljubimci" }).kategorija);
});

test("vet specialization is limited to the three supported values", () => {
  const valid = entityValidators.createVet({
    ime: "Ana", prezime: "Anić", specijalizacija: "Kućni ljubimci", kontakt: "123",
  });
  assert.equal(valid.specijalizacija, undefined);
  const invalid = entityValidators.createVet({
    ime: "Ana", prezime: "Anić", specijalizacija: "Nešto drugo", kontakt: "123",
  });
  assert.ok(invalid.specijalizacija);
});

test("password change rules require 8 chars and matching confirmation", () => {
  const errors = authValidators.changePassword({
    current_password: "oldpassword",
    new_password: "1234567",
    confirm_password: "1234567",
  });
  assert.ok(errors.new_password);

  const mismatch = authValidators.changePassword({
    current_password: "oldpassword",
    new_password: "newpassword",
    confirm_password: "otherpassword",
  });
  assert.ok(mismatch.confirm_password);
});

test("owner tokens are invalidated after the token version changes", () => {
  assert.equal(jwt.hasCurrentTokenVersion(undefined, 0), true);
  assert.equal(jwt.hasCurrentTokenVersion(0, 0), true);
  assert.equal(jwt.hasCurrentTokenVersion(0, 1), false);
  assert.equal(jwt.hasCurrentTokenVersion("1", 1), false);
});

test("reservation rejects past values", () => {
  const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const errors = reservationValidator.createReservation({
    datum: past,
    ljubimac_id: 1,
    veterinar_id: 1,
  });
  assert.equal(errors.datum[0], "Nije moguće rezervisati termin u prošlosti.");
});

test("reservation status changes reject unknown and pending statuses", () => {
  assert.ok(reservationValidator.changeReservationStatus({ status: "UNKNOWN" }).status);
  assert.ok(reservationValidator.changeReservationStatus({ status: "PENDING" }).status);
  assert.equal(reservationValidator.changeReservationStatus({ status: "CANCELLED" }).status, undefined);
});
