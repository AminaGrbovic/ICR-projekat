import "dotenv/config";
import database from "../src/config/database.js";
import Reservation from "../src/models/Reservation.js";
import reservationStatuses from "../src/config/reservationStatuses.js";

const applyStatuses = process.argv.includes("--apply-statuses");
const applyIndexes = process.argv.includes("--apply-indexes");
const confirmation = process.argv.find((argument) => argument.startsWith("--confirm-target="));
const confirmedTarget = confirmation?.slice("--confirm-target=".length).trim();
const applyRequested = applyStatuses || applyIndexes;

async function collectionIndexesSafe() {
  try {
    return await Reservation.collection.indexes();
  } catch (error) {
    if (error?.codeName === "NamespaceNotFound" || error?.code === 26) return [];
    throw error;
  }
}

async function findDuplicates(field) {
  return Reservation.aggregate([
    { $match: { status: { $in: ["PENDING", "CONFIRMED"] } } },
    { $group: { _id: { resource: `$${field}`, datum: "$datum" }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
  ]);
}

async function findOverlaps(field) {
  const reservations = await Reservation.find({
    status: { $in: ["PENDING", "CONFIRMED"] },
  }).select(`${field} datum`).sort({ [field]: 1, datum: 1 }).lean();
  const groups = new Map();
  for (const reservation of reservations) {
    const key = reservation[field];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(reservation);
  }
  const overlaps = [];
  for (const [key, items] of groups) {
    const sorted = items.slice().sort((left, right) => left.datum - right.datum);
    for (let index = 1; index < sorted.length; index += 1) {
      const previous = sorted[index - 1];
      if (previous.datum.getTime() + 30 * 60000 > sorted[index].datum.getTime()) {
        overlaps.push({ resource: key, first: previous.datum, second: sorted[index].datum });
      }
    }
  }
  return overlaps;
}

async function main() {
  await database.connect();
  const targetName = database.mongoose.connection.name;

  if (applyRequested) {
    if (!confirmedTarget || confirmedTarget !== targetName) {
      throw new Error(
        `Izmjene zaustavljene: navedite --confirm-target=${targetName} nakon eksplicitne potvrde ciljne baze.`
      );
    }
  }

  const missing = await Reservation.countDocuments({
    $or: [{ status: { $exists: false } }, { status: null }],
  });
  console.log(`Ciljna baza: ${targetName}`);
  console.log(`Rezervacije bez statusa: ${missing}`);
  console.log(applyRequested ? "Režim: APPLY - izmjene su eksplicitno potvrđene." : "Režim: READ-ONLY - nema izmjena podataka niti indeksa.");

  const veterinarianDuplicates = await findDuplicates("veterinar_id");
  const petDuplicates = await findDuplicates("ljubimac_id");
  const veterinarianOverlaps = await findOverlaps("veterinar_id");
  const petOverlaps = await findOverlaps("ljubimac_id");
  console.log("Duplikati veterinara po datumu:", veterinarianDuplicates.length);
  console.log("Duplikati ljubimaca po datumu:", petDuplicates.length);
  console.log("Preklapanja veterinara:", veterinarianOverlaps.length);
  console.log("Preklapanja ljubimaca:", petOverlaps.length);

  const indexes = await collectionIndexesSafe();
  console.log("Postojeći indeks rezervacija:", indexes.map((index) => index.name).join(", ") || "none");

  if (applyStatuses) {
    if (veterinarianDuplicates.length || petDuplicates.length || veterinarianOverlaps.length || petOverlaps.length) {
      throw new Error("Migracija statusa zaustavljena zbog duplikata ili preklapanja.");
    }
    const result = await Reservation.updateMany(
      { $or: [{ status: { $exists: false } }, { status: null }] },
      { $set: { status: reservationStatuses.CONFIRMED } }
    );
    console.log(`Postavljeno CONFIRMED statusa: ${result.modifiedCount}`);
  }

  if (applyIndexes) {
    if (veterinarianDuplicates.length || petDuplicates.length || veterinarianOverlaps.length || petOverlaps.length) {
      throw new Error("Migracija indeksa zaustavljena zbog duplikata ili preklapanja.");
    }
    await Reservation.collection.createIndex(
      { veterinar_id: 1, datum: 1 },
      {
        unique: true,
        name: "active_veterinarian_appointment_unique",
        partialFilterExpression: { status: { $in: ["PENDING", "CONFIRMED"] } },
      }
    );
    await Reservation.collection.createIndex(
      { ljubimac_id: 1, datum: 1 },
      {
        unique: true,
        name: "ljubimac_id_1_datum_1",
        partialFilterExpression: { status: { $in: ["PENDING", "CONFIRMED"] } },
      }
    );
    const verified = await collectionIndexesSafe();
    const vetVerified = verified.some((index) => index.name === "active_veterinarian_appointment_unique");
    const petVerified = verified.some((index) => index.name === "ljubimac_id_1_datum_1");
    if (!vetVerified || !petVerified) {
      throw new Error("Novi parcijalni indeksi nisu uspješno potvrđeni.");
    }
    console.log("Novi parcijalni indeksi kreirani ili već postoje i potvrđeni.");
  }

  await database.mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error.message);
  await database.mongoose.disconnect();
  process.exit(1);
});
