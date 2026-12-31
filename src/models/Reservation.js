import database from "../config/database.js";
import reservationStatuses from "../config/reservationStatuses.js";

const { mongoose } = database;

const reservationSchema = new mongoose.Schema(
  {
    _id: Number,
    rezervacija_id: Number,
    datum: { type: Date, required: true },
    vlasnik_id: { type: Number, required: true, min: 1 },
    veterinar_id: { type: Number, required: true, min: 1 },
    ljubimac_id: { type: Number, required: true, min: 1 },
    status: {
      type: String,
      enum: Object.values(reservationStatuses).filter((value) => typeof value === "string"),
      default: reservationStatuses.CONFIRMED,
    },
    cancelledAt: Date,
    cancellationReason: { type: String, trim: true, maxlength: 255 },
    cancelledByRole: { type: String, enum: ["owner", "admin"] },
    cancelledById: Number,
    statusChangedAt: Date,
    statusChangedByRole: { type: String, enum: ["owner", "admin", "vet"] },
    statusChangedById: Number,
  },
  {
    timestamps: true,
    autoIndex: false,
    toJSON: {
      virtuals: true,
      transform: (_doc, value) => {
        delete value._id;
        delete value.__v;
        return value;
      },
    },
  }
);

reservationSchema.virtual("owner", {
  ref: "Owner",
  localField: "vlasnik_id",
  foreignField: "vlasnik_id",
  justOne: true,
});
reservationSchema.virtual("pet", {
  ref: "Pet",
  localField: "ljubimac_id",
  foreignField: "ljubimac_id",
  justOne: true,
});
reservationSchema.virtual("vet", {
  ref: "Vet",
  localField: "veterinar_id",
  foreignField: "veterinar_id",
  justOne: true,
});

reservationSchema.index(
  { veterinar_id: 1, datum: 1 },
  {
    name: "active_veterinarian_appointment_unique",
    unique: true,
    partialFilterExpression: {
      status: { $in: ["PENDING", "CONFIRMED"] }
    }
  }
);

reservationSchema.index(
  { ljubimac_id: 1, datum: 1 },
  {
    name: "ljubimac_id_1_datum_1",
    unique: true,
    partialFilterExpression: {
      status: { $in: ["PENDING", "CONFIRMED"] }
    }
  }
);

export default
  mongoose.models.Reservation ||
  mongoose.model("Reservation", reservationSchema, "reservations");
