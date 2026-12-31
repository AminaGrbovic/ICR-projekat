export default Object.freeze({
  PENDING: "PENDING",
  CONFIRMED: "CONFIRMED",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
  NO_SHOW: "NO_SHOW",
  ACTIVE: Object.freeze(["PENDING", "CONFIRMED"]),
  FINAL: Object.freeze(["COMPLETED", "CANCELLED", "NO_SHOW"]),
});
