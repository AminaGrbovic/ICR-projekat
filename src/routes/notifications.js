import express from "express";
import controller from "../controllers/notificationController.js";
import authenticate from "../middleware/authenticate.js";
import authorize from "../middleware/authorize.js";
import asyncHandler from "../utils/asyncHandler.js";

const router = express.Router();
router.use(authenticate, authorize("owner", "vet", "admin"));
router.get("/", asyncHandler(controller.list));
router.get("/unread-count", asyncHandler(controller.unreadCount));
router.patch("/read-all", asyncHandler(controller.markAllRead));
router.patch("/:id/read", asyncHandler(controller.markRead));

export default router;
