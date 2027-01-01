import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import errors from "./errors.js";

const { AppError } = errors;

function secret() {
  if (!process.env.JWT_SECRET) {
    throw new AppError(500, "JWT_SECRET is not configured");
  }
  return process.env.JWT_SECRET;
}

function createToken(id, role, tokenVersion) {
  const claims = { role, jti: randomUUID() };
  if (tokenVersion !== undefined) claims.tokenVersion = tokenVersion;
  return jwt.sign(claims, secret(), { subject: String(id), expiresIn: "60m", algorithm: "HS256" });
}

function verifyToken(token) {
  return jwt.verify(token, secret(), { algorithms: ["HS256"] });
}

function hasCurrentTokenVersion(claimVersion, currentVersion) {
  const version = claimVersion ?? 0;
  return Number.isSafeInteger(version) && version === currentVersion;
}

export default { createToken, verifyToken, hasCurrentTokenVersion };
