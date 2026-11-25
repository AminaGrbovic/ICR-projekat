import mongoose from "mongoose";

async function connect() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI is not set. Add it to the .env file.");
  }

  let uriDatabase;
  try {
    const parsedUri = new URL(uri);
    uriDatabase = parsedUri.pathname.replace(/^\/+|\/+$/g, "").split("?")[0] || undefined;
  } catch {
    uriDatabase = undefined;
  }

  const configuredDatabase = process.env.MONGODB_DB?.trim();
  const databaseName =
    uriDatabase ||
    (/^[A-Za-z0-9_-]+$/.test(configuredDatabase || "") ? configuredDatabase : undefined);

  await mongoose.connect(uri, databaseName ? { dbName: databaseName } : undefined);
}

export default { mongoose, connect };
