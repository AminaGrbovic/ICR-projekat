import database from "../config/database.js";
import { PET_CATEGORIES } from "../config/petCategories.js";

const { mongoose } = database;

const vetSchema = new mongoose.Schema(
  {
    _id: Number,
    veterinar_id: Number,
    ime: { type: String, trim: true, maxlength: 255 },
    prezime: { type: String, trim: true, maxlength: 255 },
    specijalizacija: {
      type: String,
      trim: true,
      maxlength: 255,
      enum: PET_CATEGORIES,
    },
    kontakt: { type: String, trim: true, maxlength: 255 },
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

vetSchema.virtual("reservations", {
  ref: "Reservation",
  localField: "veterinar_id",
  foreignField: "veterinar_id",
});

export default mongoose.models.Vet || mongoose.model("Vet", vetSchema, "vets");
