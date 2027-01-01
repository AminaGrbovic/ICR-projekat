import database from "../config/database.js";
import SecurityAudit from "../models/SecurityAudit.js";

export default function audit(activity, details = {}) {
  const record = {
    at: new Date(),
    activity,
    role: ["admin", "owner", "vet"].includes(details.role) ? details.role : undefined,
    userId: Number.isSafeInteger(details.userId) ? details.userId : undefined,
    recordId: Number.isSafeInteger(details.recordId) ? details.recordId : undefined,
    outcome: ["success", "rejected", "failed"].includes(details.outcome)
      ? details.outcome
      : "unknown",
  };
  console.log(`[PAWS-AUDIT] ${JSON.stringify({
    at: record.at.toISOString(),
    activity,
    role: record.role,
    userId: record.userId,
    recordId: record.recordId,
    outcome: record.outcome,
  })}`);
  if (
    database.mongoose.connection.readyState === 1 &&
    !process.env.NODE_TEST_CONTEXT &&
    !process.execArgv?.includes("--test") &&
    !process.argv?.includes("--test")
  ) {
    SecurityAudit.create(record).catch((error) => {
      console.error("[PAWS-AUDIT] Neuspješno trajno evidentiranje sigurnosnog događaja:", error.message);
    });
  }
}
