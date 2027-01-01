import database from "../config/database.js";

const { mongoose } = database;

const ownerSchema = new mongoose.Schema(
  {
    _id: Number,
    vlasnik_id: Number,
    ime: { type: String, required: true, trim: true, maxlength: 255 },
    prezime: { type: String, required: true, trim: true, maxlength: 255 },
    adresa: { type: String, required: true, trim: true, maxlength: 255 },
    tel: { type: String, required: true, trim: true, maxlength: 255 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 255,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Unesite ispravnu email adresu."],
    },
    username: { type: String, required: true, trim: true, maxlength: 255 },
    password: { type: String, select: false },
    tokenVersion: { type: Number, default: 0 },
    status: Number,
    reservationLockToken: { type: String, select: false },
    reservationLockUntil: { type: Date, select: false },
  },
  {
    timestamps: false,
    toJSON: {
      transform: (_doc, value) => {
        delete value._id;
        delete value.password;
        delete value.__v;
        return value;
      },
    },
  }
);

ownerSchema.index({ username: 1 }, { unique: true });
ownerSchema.index({ email: 1 }, { unique: true });
ownerSchema.virtual("pets", {
  ref: "Pet",
  localField: "vlasnik_id",
  foreignField: "vlasnik_id",
});
ownerSchema.virtual("reservations", {
  ref: "Reservation",
  localField: "vlasnik_id",
  foreignField: "vlasnik_id",
});

export default
  mongoose.models.Owner || mongoose.model("Owner", ownerSchema, "owners");
