import database from "../config/database.js";

const { mongoose } = database;

const prescribedMedicineSchema = new mongoose.Schema(
  {
    lijek_id: { type: Number, required: true, min: 1, immutable: true },
    naziv_lijeka: { type: String, required: true, trim: true, maxlength: 255, immutable: true },
    doza: { type: String, required: true, trim: true, maxlength: 100, immutable: true },
    ucestalost: { type: String, required: true, trim: true, maxlength: 100, immutable: true },
    trajanje: { type: String, required: true, trim: true, maxlength: 100, immutable: true },
    uputstva: { type: String, trim: true, maxlength: 1000, immutable: true },
  },
  { _id: false }
);

const examinationSchema = new mongoose.Schema(
  {
    _id: Number,
    pregled_id: { type: Number, required: true, min: 1, immutable: true },
    rezervacija_id: { type: Number, required: true, min: 1, immutable: true },
    ljubimac_id: { type: Number, required: true, min: 1, immutable: true },
    veterinar_id: { type: Number, required: true, min: 1, immutable: true },
    vlasnik_id: { type: Number, required: true, min: 1, immutable: true },
    evidentirao_veterinar_id: { type: Number, required: true, min: 1, immutable: true },
    datum_pregleda: { type: Date, required: true, immutable: true },
    razlog_dolaska: { type: String, required: true, trim: true, maxlength: 500, immutable: true },
    nalaz: { type: String, required: true, trim: true, maxlength: 5000, immutable: true },
    dijagnoza: { type: String, required: true, trim: true, maxlength: 2000, immutable: true },
    simptomi_i_anamneza: { type: String, trim: true, maxlength: 5000, immutable: true },
    tezina: { type: Number, min: 0.01, max: 1000, immutable: true },
    temperatura: { type: Number, min: 25, max: 45, immutable: true },
    napomene_o_terapiji: { type: String, trim: true, maxlength: 2000, immutable: true },
    preporuke: { type: String, trim: true, maxlength: 3000, immutable: true },
    datum_naredne_kontrole: { type: Date, immutable: true },
    lijekovi: { type: [prescribedMedicineSchema], default: [], immutable: true },
  },
  {
    timestamps: true,
    autoIndex: false,
    toJSON: {
      transform: (_doc, value) => {
        delete value._id;
        delete value.__v;
        return value;
      },
    },
  }
);

examinationSchema.index(
  { rezervacija_id: 1 },
  { name: "examination_reservation_unique", unique: true }
);
examinationSchema.index(
  { ljubimac_id: 1, datum_pregleda: -1 },
  { name: "examination_pet_history" }
);
examinationSchema.index(
  { veterinar_id: 1, datum_pregleda: -1 },
  { name: "examination_assigned_vet_history" }
);
examinationSchema.index(
  { evidentirao_veterinar_id: 1, datum_pregleda: -1 },
  { name: "examination_vet_history" }
);

export default mongoose.models.Examination ||
  mongoose.model("Examination", examinationSchema, "examinations");
