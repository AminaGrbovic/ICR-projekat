import database from "../config/database.js";
import { PET_CATEGORIES } from "../config/petCategories.js";

const { mongoose } = database;

const petSchema = new mongoose.Schema(
  {
    _id: Number,
    ljubimac_id: Number,
    ime: { type: String, required: true, trim: true, maxlength: 255 },
    vrsta: { type: String, required: true, trim: true, maxlength: 255 },
    kategorija: {
      type: String,
      trim: true,
      enum: PET_CATEGORIES,
    },
    rasa: { type: String, trim: true, maxlength: 255 },
    pol: { type: String, trim: true, enum: ["Mužjak", "Ženka"], maxlength: 50 },
    datum_rodjenja: {
      type: String,
      trim: true,
      validate: {
        validator: (value) => !value || /^\d{4}-\d{2}-\d{2}$/.test(value),
        message: "Datum rođenja mora biti u formatu YYYY-MM-DD.",
      },
    },
    tezina: { type: Number, min: [0.01, "Težina mora biti broj veći od nule."] },
    vlasnik_id: { type: Number, required: true, min: 1 },
    status: Number,
  },
  {
    timestamps: false,
    toJSON: {
      transform: (_doc, value) => {
        delete value._id;
        delete value.__v;
        return value;
      },
    },
  }
);

petSchema.virtual("reservations", {
  ref: "Reservation",
  localField: "ljubimac_id",
  foreignField: "ljubimac_id",
});

export default mongoose.models.Pet || mongoose.model("Pet", petSchema, "pets");
