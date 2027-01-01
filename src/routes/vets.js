import express from "express";
import controller from "../controllers/vetController.js";
import authenticate from "../middleware/authenticate.js";
import authorize from "../middleware/authorize.js";
import asyncHandler from "../utils/asyncHandler.js";
import validate from "../middleware/validate.js";
import validators from "../validators/entities.js";
import authValidators from "../validators/auth.js";

const router = express.Router();
router.use(authenticate, authorize("owner", "admin"));
router.get("/", asyncHandler(controller.getAll));
router.get("/:id/account", authorize("admin"), asyncHandler(controller.getAccount));
router.post(
  "/:id/account",
  authorize("admin"),
  validate(authValidators.createVetAccount),
  asyncHandler(controller.createAccount)
);
router.get("/:id", asyncHandler(controller.getById));
router.patch("/:id/reactivate", authorize("admin"), asyncHandler(controller.reactivate));
router.post("/", authorize("admin"), validate(validators.createVet), asyncHandler(controller.create));
router.put("/:id", authorize("admin"), validate(validators.updateVet), asyncHandler(controller.update));
router.delete("/:id", authorize("admin"), asyncHandler(controller.remove));

export default router;
