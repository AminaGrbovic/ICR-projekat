import database from "../config/database.js";

const { mongoose } = database;

const revokedTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true, unique: true, maxlength: 64 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: false }
);

revokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.models.RevokedToken ||
  mongoose.model("RevokedToken", revokedTokenSchema, "revoked_tokens");
