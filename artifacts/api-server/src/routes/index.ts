import { Router, type IRouter } from "express";
import {
  apiLimiter,
  enrichLimiter,
  oauthLimiter,
  ordersLimiter,
  setsLimiter,
  shipLimiter,
} from "../lib/rate-limit";
import healthRouter from "./health";
import manapickRouter from "./manapick";
import manapickOAuthRouter from "./manapick-oauth";

const router: IRouter = Router();

// Baseline limit for everything under /api, then tighter limits on the routes
// that are expensive or sensitive. Both apply, so the stricter one wins.
router.use(apiLimiter);
router.use(["/manapick/oauth/start", "/manapick/oauth/callback"], oauthLimiter);
router.use("/manapick/orders/:id/ship", shipLimiter);
router.get("/manapick/orders", ordersLimiter);
router.get("/manapick/sets", setsLimiter);
router.post("/manapick/enrich", enrichLimiter);

router.use(healthRouter);
router.use(manapickOAuthRouter);
router.use(manapickRouter);

export default router;
