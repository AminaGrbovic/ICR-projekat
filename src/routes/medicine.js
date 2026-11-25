import express from "express";
import controller from "../controllers/medicineController.js";
import authenticate from "../middleware/authenticate.js";
import authorize from "../middleware/authorize.js";
import asyncHandler from "../utils/asyncHandler.js";
import validate from "../middleware/validate.js";
import validators from "../validators/entities.js";

const router = express.Router();
router.use(authenticate, authorize("admin"));
router.get("/", asyncHandler(controller.getAll));
router.get("/:id", asyncHandler(controller.getById));
router.post("/", validate(validators.createMedicine), asyncHandler(controller.create));
router.put("/:id", validate(validators.updateMedicine), asyncHandler(controller.update));
router.delete("/:id", asyncHandler(controller.remove));

export default router;
