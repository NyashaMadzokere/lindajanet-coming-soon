const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const express = require("express");
const { Pool } = require("pg");

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_SECRET = process.env.ADMIN_SECRET || "";
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "subscribers.json");
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COOKIE_NAME = "lj_admin";

const connectionString = process.env.DATABASE_URL || "";
const pool = connectionString
  ? new Pool({
      connectionString,
      max: 5,
      ssl: /render\.com|sslmode=require/i.test(connectionString)
        ? { rejectUnauthorized: false }
        : undefined,
    })
  : null;

let databaseReady = !pool;

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: false, limit: "16kb" }));
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  next();
});

const hits = new Map();

function clientIp(req) {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function tooManyRequests(ip) {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const current = hits.get(ip);
  if (!current || now > current.reset) {
    hits.set(ip, { count: 1, reset: now + windowMs });
    return false;
  }
  current.count += 1;
  return current.count > 8;
}

function readFileStore() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeFileStore(rows) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(rows, null, 2));
}

function adminToken() {
  return crypto.createHmac("sha256", ADMIN_SECRET).update("lindajanet-admin").digest("hex");
}

function cookies(req) {
  const header = req.headers.cookie || "";
  const parsed = {};
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    parsed[key] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return parsed;
}

function isAdmin(req) {
  return Boolean(ADMIN_SECRET) && cookies(req)[COOKIE_NAME] === adminToken();
}

function setAdminCookie(res, req) {
  const secure = req.secure || req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `${COOKIE_NAME}=${adminToken()}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure}`
  );
}

function clearAdminCookie(res) {
  res.setHeader("Set-Cookie", `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function pageShell(title, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex" />
  <title>${escapeHtml(title)}</title>
  <link rel="icon" href="/logo.jpg" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/styles.css" />
</head>
<body>
  <main class="card admin">
    ${body}
  </main>
</body>
</html>`;
}

async function addSubscriber(email) {
  if (pool) {
    const result = await pool.query(
      `INSERT INTO subscribers (email) VALUES ($1)
       ON CONFLICT (email) DO NOTHING
       RETURNING id`,
      [email]
    );
    return result.rowCount > 0;
  }

  const rows = readFileStore();
  if (rows.some((row) => row.email === email)) return false;
  rows.push({ email, created_at: new Date().toISOString() });
  writeFileStore(rows);
  return true;
}

async function listSubscribers() {
  if (pool) {
    const result = await pool.query(
      `SELECT email, created_at FROM subscribers ORDER BY created_at DESC`
    );
    return result.rows;
  }
  return readFileStore()
    .slice()
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/subscribe", async (req, res) => {
  if (req.body && req.body.company) {
    res.json({ ok: true, message: "You're on the list. We'll write when the store opens." });
    return;
  }

  if (tooManyRequests(clientIp(req))) {
    res.status(429).json({ ok: false, message: "Too many attempts. Please try again later." });
    return;
  }

  const email = String((req.body && req.body.email) || "")
    .trim()
    .toLowerCase();

  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    res.status(400).json({ ok: false, message: "Enter a valid email address." });
    return;
  }

  if (pool && !databaseReady) {
    res.status(503).json({ ok: false, message: "The list is still starting. Please try again in a moment." });
    return;
  }

  try {
    const created = await addSubscriber(email);
    res.json({
      ok: true,
      message: created
        ? "You're on the list. We'll write when the store opens."
        : "You're already on the list. We'll write when the store opens.",
    });
  } catch (error) {
    console.error("Failed to save email", error);
    res.status(500).json({ ok: false, message: "We couldn't save that email. Please try again." });
  }
});

app.get("/admin", async (req, res) => {
  if (!ADMIN_SECRET) {
    res
      .status(503)
      .type("html")
      .send(
        pageShell(
          "Linda Janet list",
          `<h1>Email list</h1><p class="note bad">Set ADMIN_SECRET before this page can open.</p>`
        )
      );
    return;
  }

  if (!isAdmin(req)) {
    res.type("html").send(
      pageShell(
        "Linda Janet list",
        `<h1>Email list</h1>
         <p class="lede">Sign in with the admin secret to see who joined the list.</p>
         <form method="post" action="/admin/login">
           <label for="secret">Admin secret</label>
           <input id="secret" name="secret" type="password" autocomplete="current-password" required />
           <p class="note"></p>
           <button type="submit">Open list</button>
         </form>`
      )
    );
    return;
  }

  try {
    const rows = await listSubscribers();
    const table =
      rows.length === 0
        ? `<p class="empty">No emails yet.</p>`
        : `<table>
            <thead><tr><th>Email</th><th>Joined</th></tr></thead>
            <tbody>
              ${rows
                .map((row) => {
                  const when = new Date(row.created_at);
                  const label = Number.isNaN(when.getTime()) ? "" : when.toLocaleString("en-GB");
                  return `<tr><td>${escapeHtml(row.email)}</td><td>${escapeHtml(label)}</td></tr>`;
                })
                .join("")}
            </tbody>
          </table>`;

    res.type("html").send(
      pageShell(
        "Linda Janet list",
        `<h1>Email list</h1>
         <div class="admin-bar">
           <p class="admin-meta">${rows.length} ${rows.length === 1 ? "person" : "people"}</p>
           <a href="/admin/export.csv">Download CSV</a>
         </div>
         ${table}
         <form method="post" action="/admin/logout">
           <button class="linkish" type="submit">Sign out</button>
         </form>`
      )
    );
  } catch (error) {
    console.error("Failed to list emails", error);
    res.status(500).type("html").send(pageShell("Linda Janet list", `<h1>Email list</h1><p class="note bad">The list could not be loaded.</p>`));
  }
});

app.post("/admin/login", (req, res) => {
  const secret = String((req.body && req.body.secret) || "");
  if (!ADMIN_SECRET || secret !== ADMIN_SECRET) {
    res.status(401).type("html").send(
      pageShell(
        "Linda Janet list",
        `<h1>Email list</h1>
         <p class="note bad">That secret didn't match.</p>
         <form method="post" action="/admin/login">
           <label for="secret">Admin secret</label>
           <input id="secret" name="secret" type="password" autocomplete="current-password" required />
           <button type="submit">Open list</button>
         </form>`
      )
    );
    return;
  }
  setAdminCookie(res, req);
  res.redirect("/admin");
});

app.post("/admin/logout", (_req, res) => {
  clearAdminCookie(res);
  res.redirect("/admin");
});

app.get("/admin/export.csv", async (req, res) => {
  if (!isAdmin(req)) {
    res.status(401).type("text").send("Sign in at /admin first.");
    return;
  }
  const rows = await listSubscribers();
  const lines = ["email,created_at"];
  for (const row of rows) {
    const email = String(row.email).replaceAll('"', '""');
    const created = new Date(row.created_at).toISOString();
    lines.push(`"${email}",${created}`);
  }
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=\"lindajanet-emails.csv\"");
  res.send(lines.join("\n"));
});

app.use(express.static(path.join(__dirname, "public")));

async function prepareDatabase() {
  if (!pool) return;
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS subscribers (
          id SERIAL PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      databaseReady = true;
      console.log("Email storage: Postgres");
      return;
    } catch (error) {
      console.error(`Database not ready (attempt ${attempt}): ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
  console.error("Database did not become ready. The page will stay up, but new emails cannot be saved yet.");
}

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Linda Janet coming soon listening on 0.0.0.0:${PORT}`);
  if (!pool) console.log(`Email storage: local file ${DATA_FILE}`);
  prepareDatabase();
});
