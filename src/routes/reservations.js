import express from "express";
import controller from "../controllers/reservationController.js";
import authenticate from "../middleware/authenticate.js";
import authorize from "../middleware/authorize.js";
import validate from "../middleware/validate.js";
import validator from "../validators/reservation.js";
import asyncHandler from "../utils/asyncHandler.js";
import reservationCreateLimit from "../middleware/reservationCreateLimit.js";

const router = express.Router();
router.use(authenticate, authorize("owner", "admin"));
router.get("/", asyncHandler(controller.getAll));
router.get("/availability", asyncHandler(controller.availability));
router.post(
  "/",
  authorize("owner", "admin"),
  reservationCreateLimit,
  validate(validator.createReservation),
  asyncHandler(controller.create)
);
router.delete("/:id", authorize("owner", "admin"), asyncHandler(controller.remove));
router.patch(
  "/:id/status",
  authorize("owner", "admin"),
  validate(validator.changeReservationStatus),
  asyncHandler(controller.changeStatus)
);

export default router;
