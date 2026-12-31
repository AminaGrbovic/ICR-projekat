import express from "express";
import controller from "../controllers/vetPortalController.js";
import authenticate from "../middleware/authenticate.js";
import authorize from "../middleware/authorize.js";
import validate from "../middleware/validate.js";
import validators from "../validators/auth.js";
import asyncHandler from "../utils/asyncHandler.js";
import examinationController from "../controllers/examinationController.js";

const router = express.Router();

router.use(authenticate, authorize("vet"));
router.get("/me", asyncHandler(controller.getMe));
router.get("/me/reservations", asyncHandler(controller.getReservations));
router.get("/me/reservations/:id", asyncHandler(controller.getReservation));
router.get("/medicines", asyncHandler(examinationController.getMedicines));
router.put("/me/password", validate(validators.changePassword), asyncHandler(controller.changePassword));

export default router;
