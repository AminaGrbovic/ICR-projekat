import express from "express";
import controller from "../controllers/authController.js";
import validate from "../middleware/validate.js";
import validators from "../validators/auth.js";
import asyncHandler from "../utils/asyncHandler.js";
import authenticate from "../middleware/authenticate.js";
import authorize from "../middleware/authorize.js";
import loginRateLimit from "../middleware/loginRateLimit.js";

const router = express.Router();

router.post(
  "/owners/register",
  validate(validators.registerOwner),
  asyncHandler(controller.registerOwner)
);
router.post(
  "/login",
  loginRateLimit,
  validate(validators.login),
  asyncHandler(controller.login)
);
router.put(
  "/owners/me/password",
  authenticate,
  authorize("owner"),
  validate(validators.changePassword),
  asyncHandler(controller.changePassword)
);

export default router;
