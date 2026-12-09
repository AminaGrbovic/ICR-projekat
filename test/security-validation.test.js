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
});

test("pet requires all protected fields and rejects invalid weight/future date", () => {
  const errors = entityValidators.createPet({
    ime: "Mila", vrsta: "Pas", rasa: "", pol: "", datum_rodjenja: "2099-01-01", tezina: -2,
  });
  assert.ok(errors.rasa);
  assert.ok(errors.pol);
  assert.ok(errors.datum_rodjenja);
  assert.ok(errors.tezina);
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
