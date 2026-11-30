
import { Router } from "express";

import {
  getAllMobiles,
  getSingleMobile,
  updateMobile,
  deleteMobile,
} from "../controllers/mobile.controller.js";

import {
  isLoggedIn,
  authorisedRoles,
} from "../middleware/auth.middleware.js";

const router = Router();

router.use(isLoggedIn);

// Inventory access
router.get("/all", getAllMobiles);
router.get("/:id", getSingleMobile);

// Inventory management
router.put("/:id/update", authorisedRoles("ADMIN"), updateMobile);
router.delete("/:id/delete", authorisedRoles("ADMIN"), deleteMobile);

export default router;
