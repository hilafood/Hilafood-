import express from "express";
import { neon } from "@neondatabase/serverless";
import crypto from "node:crypto";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "16kb" }));

const allowedOrigins = new Set([
  "https://mamanyar.pages.dev",
  "https://hilamam.ir",
  "https://www.hilamam.ir",
  "https://mamanyar.hilamam.ir",
  "https://hilafood.github.io"
]);

app.use((req, res, next) => {
  const origin = req.headers.origin || "";
  if (allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS, GET");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const sql = () => {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured");
  return neon(process.env.DATABASE_URL);
};
let tableReady;
async function ensureTable() {
  if (!tableReady) tableReady = sql()`CREATE TABLE IF NOT EXISTS mamanyar_eitaa_welcome (
    user_id TEXT PRIMARY KEY,
    welcomed_at TIMESTAMPTZ NOT NULL
  )`;
  return tableReady;
}

const hex = bytes => Buffer.from(bytes).toString("hex");
function safeEqualHex(a, b) {
  if (!/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}
function verifyInitData(raw, botToken) {
  if (typeof raw !== "string" || raw.length < 20 || raw.length > 10000) return null;
  const params = new URLSearchParams(raw);
  const values = new Map();
  for (const [key, value] of params.entries()) {
    if (values.has(key)) return null;
    values.set(key, value);
  }
  const receivedHash = values.get("hash") || "";
  const authDate = Number(values.get("auth_date"));
  if (!/^[a-f0-9]{64}$/i.test(receivedHash) || !Number.isInteger(authDate)) return null;
  const age = Math.floor(Date.now() / 1000) - authDate;
  if (age < -60 || age > 3600) return null;
  values.delete("hash");
  const checkString = [...values.entries()]
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => key + "=" + value).join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const calculatedHash = hex(crypto.createHmac("sha256", secretKey).update(checkString).digest());
  if (!safeEqualHex(calculatedHash, receivedHash)) return null;
  let user = null;
  if (values.has("user")) {
    try { user = JSON.parse(values.get("user")); } catch { return null; }
    if (!user || !Number.isSafeInteger(Number(user.id))) return null;
  }
  return {
    user: user ? {
      id: String(user.id),
      first_name: String(user.first_name || "").slice(0, 100),
      last_name: String(user.last_name || "").slice(0, 100),
      username: String(user.username || "").slice(0, 100),
      language_code: String(user.language_code || "").slice(0, 20)
    } : null,
    auth_date: authDate
  };
}

app.get("/health", (_req, res) => res.json({ ok: true, service: "mamanyar-auth" }));

app.post("/api/eitaa-auth", async (req, res) => {
  const origin = req.headers.origin || "";
  if (!allowedOrigins.has(origin)) return res.status(403).json({ ok: false, error: "مبدأ درخواست مجاز نیست." });
  const token = process.env.EITAA_TOKEN;
  if (!token) return res.status(503).json({ ok: false, error: "توکن ربات ایتا در سرور تنظیم نشده است." });
  try {
    const verified = verifyInitData(req.body?.initData, token);
    if (!verified) return res.status(401).json({ ok: false, error: "اطلاعات ورود ایتا معتبر نیست یا زمان آن گذشته است." });
    if (!verified.user?.id) return res.status(401).json({ ok: false, error: "شناسه کاربر ایتا دریافت نشد." });
    await ensureTable();
    const db = sql();
    const existingRows = await db`SELECT user_id FROM mamanyar_eitaa_welcome WHERE user_id = ${verified.user.id} LIMIT 1`;
    const existing = existingRows.length > 0;
    let welcomeSent = false;
    if (req.body?.sendWelcome === true && !existing) {
      if (req.body?.writeAccessGranted !== true) return res.status(403).json({ ok: false, error: "مجوز ارسال پیام ایتا تأیید نشده است." });
      const base = `https://eitaayar.ir/api/${encodeURIComponent(token)}`;
      const form = new FormData();
      form.set("chat_id", verified.user.id);
      form.set("text", "سلام و خوش آمدید به مامان‌یار 🌷\nاز همراهی شما سپاسگزاریم. امیدواریم این برنامک در مسیر مراقبت و رشد کودک همراه مطمئنی برای شما باشد.");
      const response = await fetch(base + "/sendMessage", { method: "POST", body: form });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.ok !== true) {
        return res.json({ ok: true, authenticated: true, user: verified.user, authDate: verified.auth_date, welcomeNeeded: true, welcomeSent: false });
      }
      await db`INSERT INTO mamanyar_eitaa_welcome (user_id, welcomed_at) VALUES (${verified.user.id}, NOW()) ON CONFLICT (user_id) DO NOTHING`;
      welcomeSent = true;
    }
    return res.json({ ok: true, authenticated: true, user: verified.user, authDate: verified.auth_date, welcomeNeeded: !existing && !welcomeSent, welcomeSent });
  } catch (error) {
    console.error("eitaa-auth failure:", error?.message || error);
    return res.status(400).json({ ok: false, error: "بررسی ورود ایتا انجام نشد." });
  }
});

const port = Number(process.env.PORT || 3000);
app.listen(port, "0.0.0.0", () => console.log(`Mamanyar auth API listening on ${port}`));
