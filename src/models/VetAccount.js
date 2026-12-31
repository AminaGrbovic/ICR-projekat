import database from "../config/database.js";

const { mongoose } = database;

const vetAccountSchema = new mongoose.Schema(
  {
    veterinar_id: { type: Number, required: true, min: 1 },
    username: { type: String, required: true, trim: true, maxlength: 255 },
    passwordHash: { type: String, required: true, select: false },
    tokenVersion: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, value) => {
        delete value._id;
        delete value.passwordHash;
        delete value.tokenVersion;
        delete value.__v;
        return value;
      },
    },
  }
);

vetAccountSchema.index({ veterinar_id: 1 }, { unique: true });
vetAccountSchema.index({ username: 1 }, { unique: true });

export default mongoose.models.VetAccount ||
  mongoose.model("VetAccount", vetAccountSchema, "vet_accounts");
