import express from "express";
import { verifyMailConfig } from "./utils/email";
import cors from "cors";
import helmet from "helmet";
import session from "express-session";
import path from "path";
import MongoStore from "connect-mongo";
import passport from "passport";
import { PORT, SESSION_SECRET } from "./config";
import { connectToDatabase } from "./db";
import { currentSqlite } from "./sqlite/driver";
import { SqliteSessionStore } from "./sqlite/sessionStore";
import { assertLocalDemoAllowed, ensureLocalDemoUser, isLocalDemo } from "./utils/localDemo";
import "./passport"; // configure local strategy, serialize/deserialize

import authRoutes from "./routes/auth";
import accountRoutes from "./routes/accounts";
import accountTypesRoutes from "./routes/accountTypes";
import transactionRoutes from "./routes/transactions";
import budgetRoutes from "./routes/budgets";
import debtRoutes from "./routes/debts";
import debtStrategyRoutes from "./routes/debtStrategies";
import investmentRecommendationsRoutes from "./routes/investmentRecommendations";
import financialPlansRoutes from "./routes/financialPlans";
import importRoutes from "./routes/import";
import analyticsRoutes from "./routes/analytics";
import categoriesRoutes from "./routes/categories";
import taxRoutes from "./routes/tax";
import goalsRoutes from "./routes/goals";
import netWorthRoutes from "./routes/netWorth";
import pathForwardRoutes from "./routes/pathForward";
import billsRoutes from "./routes/bills";
import propertiesRoutes from "./routes/properties";
import gicRoutes from "./routes/gic";
import portfolioRoutes from "./routes/portfolio";
import insuranceRoutes from "./routes/insurance";
import incomeRoutes from "./routes/income";
import notificationsRoutes from "./routes/notifications";
import reportsRoutes from "./routes/reports";
import recurringRoutes from "./routes/recurring";
import plaidRoutes from "./routes/plaid";
import mlRoutes from "./routes/ml";
import insightsRoutes from "./routes/insights";
import demoRoutes from "./routes/demo";
import setupRoutes from "./routes/setup";
import fhsaRoutes from "./routes/fhsa";
import respRoutes from "./routes/resp";
import tfsaTrackerRoutes from "./routes/tfsa";
import rrspTrackerRoutes from "./routes/rrsp";
import contactRoutes from "./routes/contact";
import adminRoutes from "./routes/admin";
import assistantRoutes from "./routes/assistant";
import { startScheduler } from "./jobs/scheduler";

const app = express();

const isProd = process.env.NODE_ENV === "production";
// The desktop app runs with NODE_ENV=production (for static-file serving,
// see below) but always talks to itself over plain http://127.0.0.1, never
// TLS — a Secure-flagged cookie would just never get sent back, breaking
// login entirely. DESKTOP_DB_PATH is set only by the Electron shell.
const isDesktop = !!process.env.DESKTOP_DB_PATH;

// Render terminates TLS at the load balancer — trust proxy so cookies are secure
if (isProd && !isDesktop) app.set("trust proxy", 1);

// ── 0. Security headers ───────────────────────────────────────────────────────
// CSP disabled for now: a default-src 'self' policy would block the Plaid Link
// iframe/script (cdn.plaid.com) and Vite's injected styles without further tuning.
app.use(helmet({ contentSecurityPolicy: false }));

// ── 1. Static files served FIRST — no session/auth needed for assets ──────────
// __dirname at runtime = server/dist, so ../../web/dist = repo-root/web/dist
const frontendDist = path.join(__dirname, "../../web/dist");
if (isProd) {
  app.use(express.static(frontendDist));
}

// ── 2. CORS ───────────────────────────────────────────────────────────────────
const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL] : []),
  // Moved development ports (tools/dev/run-dev.mjs).
  ...[process.env.FINANCE_WEB_PORT, process.env.PORTAL_PORT].filter(Boolean).map((p) => `http://localhost:${p}`),
  // Render injects RENDER_EXTERNAL_URL automatically — allows the app's own origin
  ...(process.env.RENDER_EXTERNAL_URL ? [process.env.RENDER_EXTERNAL_URL] : []),
  // The desktop app picks a random free port per launch (electron/main.js) and
  // is its own frontend origin — APP_URL is set only by the Electron shell.
  ...(process.env.APP_URL ? [process.env.APP_URL] : []),
];

app.use(cors({
  origin: (origin, cb) => {
    // Allow server-to-server / Render health checks (no Origin) and listed origins
    if (!origin || allowedOrigins.includes(origin)) cb(null, true);
    else cb(new Error(`CORS: ${origin} not allowed`));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  optionsSuccessStatus: 200,
}));

// ── 3. Request logging ────────────────────────────────────────────────────────
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// PDF/CSV uploads go through multer (multipart), so JSON bodies are small;
// 50mb let unauthenticated requests force large allocations before parsing.
app.use(express.json({ limit: "5mb" }));

async function main() {
  assertLocalDemoAllowed();
  // SQLite locally and in the desktop app, MongoDB for the hosted version (db.ts).
  const db = await connectToDatabase();
  // Local demo: prepare the demo account now, so the first page load is quick.
  if (isLocalDemo()) ensureLocalDemoUser().catch((err) => console.error("Local demo setup failed:", err));

  // ── 4. Session + Passport (API routes only need these) ─────────────────────
  const SESSION_TTL_SEC = 7 * 24 * 60 * 60;

  // Sessions live in the same database as the data.
  let sessionStore: session.Store;
  if (db.kind === "sqlite") {
    sessionStore = new SqliteSessionStore(currentSqlite()!, SESSION_TTL_SEC);
  } else {
    sessionStore = new MongoStore({ mongoUrl: db.uri, ttl: SESSION_TTL_SEC, touchAfter: 24 * 3600 });
  }
  sessionStore.on("error", (err) => {
    console.error("Session store error:", err);
  });

  app.use(
    session({
      secret: SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      store: sessionStore,
      cookie: {
        secure: isProd && !isDesktop,
        httpOnly: true,
        sameSite: "lax",
        maxAge: SESSION_TTL_SEC * 1000,
      },
    })
  );

  app.use(passport.initialize());
  app.use(passport.session());

  // ── 5. API routes ───────────────────────────────────────────────────────────
  app.use("/api/auth", authRoutes);
  app.use("/api/accounts", accountRoutes);
  app.use("/api/account-types", accountTypesRoutes);
  app.use("/api/transactions", transactionRoutes);
  app.use("/api/budgets", budgetRoutes);
  app.use("/api/debts", debtRoutes);
  app.use("/api/debt-strategies", debtStrategyRoutes);
  app.use("/api/investment-recommendations", investmentRecommendationsRoutes);
  app.use("/api/financial-plans", financialPlansRoutes);
  app.use("/api/import", importRoutes);
  app.use("/api/analytics", analyticsRoutes);
  app.use("/api/categories", categoriesRoutes);
  app.use("/api/tax-accounts", taxRoutes);
  app.use("/api/goals", goalsRoutes);
  app.use("/api/net-worth", netWorthRoutes);
  app.use("/api/path-forward", pathForwardRoutes);
  app.use("/api/bills", billsRoutes);
  app.use("/api/properties", propertiesRoutes);
  app.use("/api/gic", gicRoutes);
  app.use("/api/portfolio", portfolioRoutes);
  app.use("/api/insurance", insuranceRoutes);
  app.use("/api/income", incomeRoutes);
  app.use("/api/notifications", notificationsRoutes);
  app.use("/api/reports", reportsRoutes);
  app.use("/api/recurring", recurringRoutes);
  app.use("/api/plaid", plaidRoutes);
  app.use("/api/ml", mlRoutes);
  app.use("/api/insights", insightsRoutes);
  app.use("/api/demo", demoRoutes);
  app.use("/api/setup", setupRoutes);
  app.use("/api/fhsa", fhsaRoutes);
  app.use("/api/resp", respRoutes);
  app.use("/api/tfsa-tracker", tfsaTrackerRoutes);
  app.use("/api/rrsp-tracker", rrspTrackerRoutes);
  // In-app AI assistant (needs ANTHROPIC_API_KEY; reports "not configured" without it).
  app.use("/api/assistant", assistantRoutes);
  // Public contact form — no session/login needed, gated by rate limiting +
  // the human-detection checks inside the route instead.
  app.use("/api/contact", contactRoutes);
  // Admin-only: contact-message inbox and user/role management (gated inside
  // the router by requireLogin + requireAdmin).
  app.use("/api/admin", adminRoutes);

  // ── 6. SPA fallback — must come before error handler ───────────────────────
  if (isProd) {
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(frontendDist, "index.html"));
    });
  }

  // ── 7. Error handler — must be last ─────────────────────────────────────────
  app.use((err: any, _req: any, res: any, _next: any) => {
    console.error("Error:", err);
    // A Mongoose schema-validation failure (a bad or unexpected value hitting
    // a `required`/`min`/`enum`/etc. rule) is a 400-shaped problem, not a
    // server-side one — and unlike a driver or SMTP error, its message never
    // contains anything sensitive, just the field/rule that failed. Treating
    // it as a generic 500 (the default below) hid a real bug behind an opaque
    // "Something went wrong on our side" with no way to tell what broke short
    // of reading the server log.
    const status = err.status || (err.name === "ValidationError" ? 400 : 500);
    // Client errors (4xx) are thrown by us with messages meant to be read.
    // Server errors are not: their text comes from drivers and third-party
    // services and can leak internals — a failed SMTP login, for instance,
    // returned Gmail's "535-5.7.8 Username and Password not accepted" to the
    // browser, naming the sending account. Log the detail, return a generic
    // message.
    const message =
      status < 500 || err.expose === true
        ? err.message
        : "Something went wrong on our side. Please try again.";
    res.status(status).json({ message });
  });

  // In local demo mode anyone who reaches the API is signed in, so it listens
  // on this computer only.
  if (isLocalDemo()) app.listen(PORT, "127.0.0.1", () => console.log(`API on http://127.0.0.1:${PORT} (local demo: this computer only)`));
  else app.listen(PORT, () => console.log(`API on http://localhost:${PORT}`));
  startScheduler();
  // Surface a bad mail credential in the boot log instead of waiting for a user
  // to discover it during a password reset. Never throws.
  void verifyMailConfig();
}

main().catch((err) => {
  console.error("Startup failed:", err);
  process.exit(1);
});
