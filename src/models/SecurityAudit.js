import database from "../config/database.js";

const { mongoose } = database;

const securityAuditSchema = new mongoose.Schema(
  {
    at: { type: Date, required: true, default: Date.now },
    activity: { type: String, required: true, maxlength: 100 },
    role: { type: String, enum: ["admin", "owner", "vet"] },
    userId: Number,
    recordId: Number,
    outcome: { type: String, required: true, maxlength: 30 },
  },
  { timestamps: false, toJSON: { transform: (_doc, value) => { delete value._id; delete value.__v; return value; } } }
);

securityAuditSchema.index({ at: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });
securityAuditSchema.index({ activity: 1, at: -1 });

export default mongoose.models.SecurityAudit ||
  mongoose.model("SecurityAudit", securityAuditSchema, "security_audit");
