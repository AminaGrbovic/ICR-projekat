export default function audit(activity, details = {}) {
  const record = {
    at: new Date().toISOString(),
    activity,
    ...details,
  };
  console.log(`[PAWS-AUDIT] ${JSON.stringify(record)}`);
}
