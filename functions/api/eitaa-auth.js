const json = (data, status = 200, origin = "") => new Response(JSON.stringify(data), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    "vary": "Origin"
  }
});

const ALLOWED_ORIGINS = new Set([
  "https://mamanyar.pages.dev",
  "https://hilafood.github.io",
  "https://hilafood.pages.dev",
  "https://hilamam.ir",
  "https://www.hilamam.ir",
  "https://mamanyar.hilamam.ir"
]);

const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");

async function hmac(keyBytes, message) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

function safeEqualHex(a, b) {
  if (!/^[a-f0-9]{64}$/i.test(a) || !/^[a-f0-9]{64}$/i.test(b)) return false;
  a = a.toLowerCase(); b = b.toLowerCase();
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifyInitData(raw, botToken) {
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

  const now = Math.floor(Date.now() / 1000);
  const age = now - authDate;
  if (age < -60 || age > 3600) return null;

  values.delete("hash");
  const checkString = [...values.entries()]
    .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => key + "=" + value)
    .join("\n");

  // Official Eitaa scheme: HMAC-SHA256("WebAppData", bot token), then
  // HMAC-SHA256(data_check_string, resulting secret key).
  const secretKey = await hmac(new TextEncoder().encode("WebAppData"), botToken);
  const calculatedHash = hex(await hmac(secretKey, checkString));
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

export async function onRequest({ request, env }) {
  const origin = request.headers.get("Origin") || "";
  const allowedOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "";
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: {
      "access-control-allow-origin": allowedOrigin,
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type",
      "access-control-max-age": "86400",
      "vary": "Origin"
    }});
  }
  if (request.method !== "POST") return json({ ok: false, error: "روش درخواست پشتیبانی نمی‌شود." }, 405, allowedOrigin);
  if (!allowedOrigin) return json({ ok: false, error: "مبدأ درخواست مجاز نیست." }, 403, "");
  if (!env.EITAA_TOKEN) return json({ ok: false, error: "توکن ربات ایتا در سرور تنظیم نشده است." }, 503, allowedOrigin);

  try {
    const body = await request.json();
    const verified = await verifyInitData(body?.initData, env.EITAA_TOKEN);
    if (!verified) return json({ ok: false, error: "اطلاعات ورود ایتا معتبر نیست یا زمان آن گذشته است." }, 401, allowedOrigin);
    if (!verified.user?.id || !env.DB) return json({ ok: false, error: "شناسه کاربر یا پایگاه داده احراز هویت در دسترس نیست." }, 503, allowedOrigin);

    await env.DB.prepare("CREATE TABLE IF NOT EXISTS mamanyar_eitaa_welcome (user_id TEXT PRIMARY KEY, welcomed_at TEXT NOT NULL)").run();
    const existing = await env.DB.prepare("SELECT user_id FROM mamanyar_eitaa_welcome WHERE user_id = ?").bind(verified.user.id).first();
    let welcomeSent = false;
    if (body?.sendWelcome === true && !existing) {
      if (body?.writeAccessGranted !== true) return json({ ok: false, error: "مجوز ارسال پیام ایتا تأیید نشده است." }, 403, allowedOrigin);
      const base = `https://eitaayar.ir/api/${encodeURIComponent(env.EITAA_TOKEN)}`;
      const form = new FormData();
      form.set("chat_id", verified.user.id);
      form.set("text", "سلام و خوش آمدید به مامان‌یار 🌷\nاز همراهی شما سپاسگزاریم. امیدواریم این برنامک در مسیر مراقبت و رشد کودک همراه مطمئنی برای شما باشد.");
      const messageResponse = await fetch(base + "/sendMessage", { method: "POST", body: form });
      const messageResult = await messageResponse.json().catch(() => ({}));
      if (!messageResponse.ok || messageResult.ok !== true) return json({ ok: true, authenticated: true, user: verified.user, authDate: verified.auth_date, welcomeNeeded: true, welcomeSent: false }, 200, allowedOrigin);
      await env.DB.prepare("INSERT OR IGNORE INTO mamanyar_eitaa_welcome (user_id, welcomed_at) VALUES (?, ?)").bind(verified.user.id, new Date().toISOString()).run();
      welcomeSent = true;
    }
    return json({ ok: true, authenticated: true, user: verified.user, authDate: verified.auth_date, welcomeNeeded: !existing && !welcomeSent, welcomeSent }, 200, allowedOrigin);
  } catch {
    return json({ ok: false, error: "بررسی ورود ایتا انجام نشد." }, 400, allowedOrigin);
  }
}
