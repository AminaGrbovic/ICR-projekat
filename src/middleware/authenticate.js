import jsonwebtoken from "jsonwebtoken";
import database from "../config/database.js";
import Admin from "../models/Admin.js";
import Owner from "../models/Owner.js";
import VetAccount from "../models/VetAccount.js";
import Vet from "../models/Vet.js";
import errors from "../utils/errors.js";
import jwt from "../utils/jwt.js";
import RevokedToken from "../models/RevokedToken.js";
import { createHash } from "node:crypto";

const { JsonWebTokenError, TokenExpiredError, NotBeforeError } = jsonwebtoken;
const { mongoose } = database;
const { AppError } = errors;
const { verifyToken, hasCurrentTokenVersion } = jwt;

export default async function authenticate(req, res, next) {
  const match = /^Bearer\s+(.+)$/i.exec(req.get("authorization") || "");
  if (!match) {
    return res.status(401).json({ message: "Vaša sesija je istekla. Prijavite se ponovo." });
  }

  let claims;
  try {
    claims = verifyToken(match[1]);
  } catch (error) {
    if (
      error instanceof JsonWebTokenError ||
      error instanceof TokenExpiredError ||
      error instanceof NotBeforeError
    ) {
      return res.status(401).json({ message: "Vaša sesija je istekla. Prijavite se ponovo." });
    }
    return next(error);
  }

  if (!["admin", "owner", "vet"].includes(claims.role) || !claims.sub) {
    return res.status(401).json({ message: "Vaša sesija je istekla. Prijavite se ponovo." });
  }
  if (claims.jti) {
    try {
      const tokenHash = createHash("sha256").update(match[1]).digest("hex");
      const revoked = await RevokedToken.findOne({ tokenHash }).select("_id");
      if (revoked) {
        return res.status(401).json({ message: "Vaša sesija je istekla. Prijavite se ponovo." });
      }
    } catch (error) {
      return next(error);
    }
  }
  if (mongoose.connection.readyState !== 1) {
    return next(new AppError(503, "Veza sa bazom podataka trenutno nije dostupna. Pokušajte ponovo kasnije."));
  }

  const id = Number(claims.sub);
  if (!Number.isSafeInteger(id)) {
    return res.status(401).json({ message: "Vaša sesija je istekla. Prijavite se ponovo." });
  }
  let user;
  let account;
  if (claims.role === "admin") {
    user = await Admin.findById(id);
  } else if (claims.role === "owner") {
    user = await Owner.findOne({ _id: id, status: 1 });
  } else {
    account = await VetAccount.findOne({ veterinar_id: id });
    if (
      !account ||
      !hasCurrentTokenVersion(claims.tokenVersion, account.tokenVersion ?? 0)
    ) {
      return res.status(401).json({ message: "Vaša sesija je istekla. Prijavite se ponovo." });
    }
    user = await Vet.findOne({ _id: id, status: 1 });
  }
  if (!user) {
    return res.status(401).json({ message: "Vaša sesija je istekla. Prijavite se ponovo." });
  }
  if (
    claims.role === "owner" &&
    !hasCurrentTokenVersion(claims.tokenVersion, user.tokenVersion ?? 0)
  ) {
    return res.status(401).json({ message: "Vaša sesija je istekla. Prijavite se ponovo." });
  }

  req.auth = { role: claims.role, user, ...(account ? { account } : {}) };
  return next();
};
