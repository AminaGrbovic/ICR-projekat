import express from "express";
import controller from "../controllers/examinationController.js";
import authenticate from "../middleware/authenticate.js";
import authorize from "../middleware/authorize.js";
import errors from "../utils/errors.js";
import validator from "../validators/examination.js";
import asyncHandler from "../utils/asyncHandler.js";

const router = express.Router();
const { AppError } = errors;

function validateCreate(req, _res, next) {
  const body = req.body || {};
  const validationInput = {
    ...body,
    ...(Array.isArray(body.lijekovi)
      ? { lijekovi: body.lijekovi.map((medicine) => ({ ...medicine })) }
      : {}),
  };
  const fieldErrors = validator.createExamination(validationInput);
  if (Object.keys(fieldErrors).length) {
    return next(new AppError(422, "Podaci medicinskog pregleda nisu ispravni.", fieldErrors));
  }
  return next();
}

router.use(authenticate, authorize("admin", "owner", "vet"));
router.get("/", asyncHandler(controller.getAll));
router.get("/:id", asyncHandler(controller.getById));
router.post("/", authorize("vet"), validateCreate, asyncHandler(controller.create));

export default router;
