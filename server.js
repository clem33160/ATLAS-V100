const express = require("express");
const session = require("express-session");
const fs = require("fs");
const path = require("path");
const products = require("./modules/products");

const app = express();
const PORT = process.env.PORT || 3000;

// --- Middlewares
app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || "ATLAS_SECRET",
  resave: false,
  saveUninitialized: true
}));

// --- Files
const DATA = path.join(__dirname, "data.json");
const LOGS = path.join(__dirname, "logs.json");

const read = () => JSON.parse(fs.readFileSync(DATA, "utf-8"));
const write = (d) => fs.writeFileSync(DATA, JSON.stringify(d, null, 2));

const readLogs = () => JSON.parse(fs.readFileSync(LOGS, "utf-8"));
const writeLogs = (l) => fs.writeFileSync(LOGS, JSON.stringify(l, null, 2));

const log = (event, extra = {}) => {
  const l = readLogs();
  l.push({ event, time: new Date().toISOString(), ...extra });
  writeLogs(l);
};

const admin = (req, res, next) =>
  req.session.admin ? next() : res.status(403).json({ error: "ADMIN ONLY" });

// --- Small utils
function computeAtlas(atlas) {
  const conv = atlas.leads ? (atlas.clients / atlas.leads) * 100 : 0;
  const arpu = atlas.clients ? (atlas.revenue / atlas.clients) : 0;
  return {
    ...atlas,
    conversion: conv.toFixed(2),
    arpu: arpu.toFixed(2)
  };
}

// ======================
// S) API PUBLIQUE (READ-ONLY + RATE LIMIT)
// ======================
const publicRate = new Map(); // ip -> {count, resetAt}

function publicLimiter(req, res, next) {
  const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "ip").toString();
  const now = Date.now();
  const slot = publicRate.get(ip);

  const LIMIT = 60;          // 60 req
  const WINDOW = 60 * 1000;  // par minute

  if (!slot || now > slot.resetAt) {
    publicRate.set(ip, { count: 1, resetAt: now + WINDOW });
    return next();
  }
  if (slot.count >= LIMIT) return res.status(429).json({ error: "RATE LIMITED" });

  slot.count++;
  publicRate.set(ip, slot);
  next();
}

// Public status (safe)
app.get("/api/public/status", publicLimiter, (req, res) => {
  const d = read();
  res.json({
    atlas: computeAtlas(d.products.atlas),
    pinball: d.products.pinball,
    updatedAt: new Date().toISOString()
  });
});

// (Optionnel) Public ping (health)
app.get("/api/public/ping", publicLimiter, (_, res) => res.json({ ok: true }));

// ======================
// AUTH ADMIN
// ======================
app.post("/api/login", (req, res) => {
  const pass = req.body.password;
  if (pass === (process.env.ADMIN_PASSWORD || "atlas")) {
    req.session.admin = true;
    return res.json({ ok: true });
  }
  res.status(401).json({ error: "BAD PASSWORD" });
});

app.post("/api/logout", (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

// ======================
// STATUS (admin + UI)
// ======================
app.get("/api/status", (req, res) => {
  const d = read();
  res.json({
    admin: !!req.session.admin,
    atlas: computeAtlas(d.products.atlas),
    pinball: d.products.pinball
  });
});

// ======================
// UPDATE (ADMIN)
// ======================
app.post("/api/atlas", admin, (req, res) => {
  const d = read();
  products.atlas(d, req.body.type);
  write(d);
  log("atlas_" + req.body.type);
  res.json({ ok: true });
});

app.post("/api/pinball", admin, (req, res) => {
  const d = read();
  products.pinball(d, req.body.action);
  write(d);
  log("pinball_" + req.body.action);
  res.json({ ok: true });
});

// Reset everything
app.post("/api/reset", admin, (req, res) => {
  const fresh = {
    products: {
      atlas: { clients: 0, leads: 0, revenue: 0 },
      pinball: { installs: 0, dau: 0, mau: 0, iap: 0 }
    }
  };
  write(fresh);
  writeLogs([]);
  log("reset");
  res.json({ reset: true });
});

// ======================
// T) DASHBOARD DATA (ADMIN) + CSV EXPORT
// ======================
app.get("/api/admin/logs", admin, (req, res) => {
  res.json(readLogs());
});

app.get("/api/export", admin, (req, res) => {
  const l = readLogs();
  const csv = "event,time\n" + l.map(e => `${e.event},${e.time}`).join("\n");
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=atlas_logs.csv");
  res.send(csv);
});

// ======================
// Q déjà prêt (webhook example)
// ======================
app.post("/api/stripe/webhook", (req, res) => {
  const d = read();
  d.products.atlas.revenue += req.body.amount || 0;
  write(d);
  log("stripe_payment");
  res.json({ received: true });
});

// ======================
// FRONT PAGES
// ======================
app.get("/", (_, res) => res.sendFile(path.join(__dirname, "index.html")));
app.get("/dashboard", admin, (_, res) => res.sendFile(path.join(__dirname, "dashboard.html")));

// ======================
app.listen(PORT, () => {
  console.log(`🚀 ATLAS ONLINE → http://127.0.0.1:${PORT}`);
});
