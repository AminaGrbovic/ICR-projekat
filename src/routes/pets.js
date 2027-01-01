import express from "express";
import controller from "../controllers/petController.js";
import authenticate from "../middleware/authenticate.js";
import authorize from "../middleware/authorize.js";
import asyncHandler from "../utils/asyncHandler.js";
import validate from "../middleware/validate.js";
import validators from "../validators/entities.js";
import examinationController from "../controllers/examinationController.js";

const router = express.Router();
router.get(
  "/:id/examinations",
  authenticate,
  authorize("owner", "admin", "vet"),
  asyncHandler(examinationController.getPetHistory)
);
router.use(authenticate, authorize("owner", "admin"));
router.get("/", asyncHandler(controller.getAll));
router.get("/:id", asyncHandler(controller.getById));
router.post("/", validate(validators.createPet), asyncHandler(controller.create));
router.put("/:id", validate(validators.updatePet), asyncHandler(controller.update));
router.patch("/:id/reactivate", authorize("admin"), asyncHandler(controller.reactivate));
router.delete("/:id", asyncHandler(controller.remove));

export default router;
