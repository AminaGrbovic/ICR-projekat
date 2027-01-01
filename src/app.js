import dotenv from "dotenv";
import express from "express";
import swaggerUi from "swagger-ui-express";
import { rateLimit } from "express-rate-limit";
import swaggerSpec from "./config/swagger.js";
import trimStrings from "./middleware/trimStrings.js";
import cors from "./middleware/cors.js";
import api from "./routes/api.js";
import helmet from "helmet";

dotenv.config();

const app = express();

if (process.env.RENDER === "true" || process.env.TRUST_PROXY === "1") {
  app.set("trust proxy", 1);
}
app.use(cors);
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      fontSrc: ["'self'", "https:", "data:"],
      frameAncestors: ["'none'"],
    },
  },
}));
app.use(express.json({ limit: "50kb" }));
app.use(express.urlencoded({ extended: true, limit: "50kb" }));
app.use(trimStrings);
app.use(
  "/api",
  rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ message: "Previše pokušaja. Pokušajte ponovo kasnije." }),
  })
);

app.get("/", (_req, res) => {
  res.send("Express server je pokrenut!");
});
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});
app.use("/api", api);
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.use((_req, res) => {
  res.status(404).json({ message: "Traženi podatak nije pronađen." });
});

app.use((error, _req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }
  if (error.type === "entity.too.large") {
    return res.status(413).json({ message: "Tijelo zahtjeva je preveliko." });
  }
  if (error.status === 422 && error.details) {
    return res.status(422).json({ message: error.message, errors: error.details });
  }
  if (error.name === "ValidationError" && error.errors) {
    const errors = Object.fromEntries(
      Object.entries(error.errors).map(([field, detail]) => [field, [detail.message]])
    );
    return res.status(422).json({
      message: "The given data was invalid.",
      errors,
    });
  }
  if (error.code === 11000) {
    const field = Object.keys(error.keyPattern || {})[0] || "data";
    return res.status(422).json({
      message: "Podaci nisu ispravni.",
      errors: {
        [field]: [
          field === "email"
            ? "Email adresa je već registrovana."
            : field === "username"
              ? "Korisničko ime već postoji."
              : "Vrijednost već postoji.",
        ],
      },
    });
  }
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return res.status(400).json({ message: "Invalid JSON body" });
  }
  if (error.status) {
    return res.status(error.status).json({ message: error.message });
  }
  console.error("Neočekivana backend greška:", {
    method: _req.method,
    path: _req.originalUrl,
    name: error.name,
    message: error.message,
  });
  return res.status(500).json({ message: "Došlo je do neočekivane greške. Pokušajte ponovo." });
});

export default app;
