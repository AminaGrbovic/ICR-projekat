import express from "express";
import asyncHandler from "../utils/asyncHandler.js";
import vetController from "../controllers/vetController.js";
import auth from "./auth.js";
import medicine from "./medicine.js";
import owners from "./owners.js";
import pets from "./pets.js";
import vets from "./vets.js";
import reservations from "./reservations.js";
import examinations from "./examinations.js";
import vetPortal from "./vetPortal.js";
import notifications from "./notifications.js";
import authenticate from "../middleware/authenticate.js";
import authorize from "../middleware/authorize.js";

const router = express.Router();

router.use(auth);
router.get(
  "/public/vets-count",
  authenticate,
  authorize("owner", "admin"),
  asyncHandler(vetController.count)
);
router.use("/medicine", medicine);
router.use("/owners", owners);
router.use("/pets", pets);
router.use("/vets", vets);
router.use("/reservations", reservations);
router.use("/examinations", examinations);
router.use("/vet", vetPortal);
router.use("/notifications", notifications);

export default router;
