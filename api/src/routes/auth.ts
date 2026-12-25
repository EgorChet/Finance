import { asyncRouter } from "../middleware/asyncRouter.js";
import { clientKey } from "../middleware/clientIp.js";
import { LoginLimiter } from "../middleware/loginLimiter.js";
import { userCanEdit, userCanEditBudget,
  authEnabled,
  bearerToken,
  checkPassword,
  createToken,
  requireAuth,
  verifyTokenDetails,
} from "../auth.js";
import { listAuthUsers, loginLabelsConfigured, parseUsername, userProfile } from "../users.js";

const router = asyncRouter();
const limiter = new LoginLimiter();

router.get("/status", (_req, res) => {
  res.json({ auth_required: authEnabled() });
});

router.post("/login", (req, res) => {
  const body = req.body as { password?: unknown; username?: unknown };
  const password = typeof body.password === "string" ? body.password : "";
  const username = typeof body.username === "string" ? body.username : "";
  if (authEnabled() && !loginLabelsConfigured()) {
    res.status(503).json({ error: "Sign-in unavailable" });
    return;
  }
  const client = clientKey(req.ip);
  const wait = authEnabled() ? limiter.retryAfter(client) : 0;
  if (wait) {
    res.setHeader("Retry-After", String(wait));
    res.status(429).json({ error: "Too many sign-in attempts. Try again in a few minutes." });
    return;
  }
  const userId = parseUsername(username);
  if (!userId) {
    if (authEnabled()) limiter.recordFailure(client);
    res.status(401).json({ error: "Unknown name" });
    return;
  }
  if (!authEnabled()) {
    const profile = userProfile(userId);
    res.json({
      token: createToken(userId),
      auth_required: false,
      user: userId,
      label: profile.label,
      users: listAuthUsers(),
    });
    return;
  }
  if (!password || !checkPassword(password, userId)) {
    limiter.recordFailure(client);
    res.status(401).json({ error: "Invalid password" });
    return;
  }
  limiter.recordSuccess(client);
  const profile = userProfile(userId);
  res.json({
    token: createToken(userId),
    auth_required: true,
    user: userId,
    label: profile.label,
    can_edit: userCanEdit(userId),
    can_edit_budget: userCanEditBudget(userId),
    users: listAuthUsers(),
  });
});

router.get("/me", requireAuth, (req, res) => {
  const details = verifyTokenDetails(bearerToken(req));
  const profile = userProfile(details.userId);
  res.json({
    user: profile.id,
    label: profile.label,
    can_edit: userCanEdit(details.userId),
    can_edit_budget: userCanEditBudget(details.userId),
    users: listAuthUsers(),
  });
});

export default router;
