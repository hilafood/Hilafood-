const CATALOG = {
  monthly: { title: "اشتراک کامل یک‌ماهه", price: 299000, days: 30, grants: ["kitchen_full","monthly","growth_full","chef","menuchin","meal_plan","foodpack_6-7","foodpack_8-9","foodpack_10-11","foodpack_12+"] },
  quarterly: { title: "اشتراک کامل سه‌ماهه", price: 799000, days: 90, grants: ["kitchen_full","quarterly","growth_full","chef","menuchin","meal_plan","foodpack_6-7","foodpack_8-9","foodpack_10-11","foodpack_12+"] },
  six_months: { title: "اشتراک کامل شش‌ماهه", price: 1399000, days: 180, grants: ["kitchen_full","six_months","growth_full","chef","menuchin","meal_plan","foodpack_6-7","foodpack_8-9","foodpack_10-11","foodpack_12+"] },
  yearly: { title: "اشتراک کامل یک‌ساله", price: 2499000, days: 365, grants: ["kitchen_full","yearly","growth_full","chef","menuchin","meal_plan","foodpack_6-7","foodpack_8-9","foodpack_10-11","foodpack_12+"] },
  "foodpack_6-7": { title: "بسته غذایی ۶ تا ۷ ماهگی · ۳۱ دستور", price: 100000, days: null, accessType: "permanent", grants: ["foodpack_6-7"] },
  "foodpack_8-9": { title: "بسته غذایی ۸ تا ۹ ماهگی · ۶۷ دستور", price: 220000, days: null, accessType: "permanent", grants: ["foodpack_8-9"] },
  "foodpack_10-11": { title: "بسته غذایی ۱۰ تا ۱۱ ماهگی · ۸۱ دستور", price: 260000, days: null, accessType: "permanent", grants: ["foodpack_10-11"] },
  "foodpack_12+": { title: "بسته غذایی ۱۲ ماه به بالا · ۳۱ دستور", price: 100000, days: null, accessType: "permanent", grants: ["foodpack_12+"] },
  growth: { title: "بسته ۳۰ روزه تکامل کودک", price: 315000, days: 30, grants: ["growth_full"] },
  chef: { title: "دستیار هوشمند آشپز", price: 199000, days: 30, grants: ["chef"] },
  menuchin: { title: "منوچین", price: 149000, days: 30, grants: ["menuchin"] },
  meal_plan: { title: "برنامه غذا", price: 149000, days: 30, grants: ["meal_plan"] },
  allergy: { title: "شروع غذای کمکی و معرفی آلرژن‌ها", price: 110880, days: null, accessType: "permanent", grants: ["allergy"] },
  blw: { title: "تغذیه به روش BLW", price: 299000, days: null, accessType: "permanent", grants: ["blw"] },
  picky_eater: { title: "راهکارهای علمی رفع بدغذایی کودک", price: 77280, days: null, accessType: "permanent", grants: ["picky_eater"] },
  menu: { title: "منوی غذای کمکی کودک", price: 133280, days: null, accessType: "permanent", grants: ["menu"] },
  asqbook: { title: "برنامه یک‌ماهه بازی و تکامل کودک", price: 315000, days: 30, grants: ["asqbook"] },
  sawiq_pack: { title: "بسته طب ایرانی: سویق کودک", price: 66080, days: null, accessType: "permanent", grants: ["sawiq_pack"] },
  iranian_weight: { title: "رژیم غذایی ۷ روزه افزایش وزن کودک", price: 299000, days: null, accessType: "permanent", grants: ["iranian_weight"] }
};
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, x-admin-secret",
    "vary": "Origin"
  }
});
const hex = bytes => [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
const hash = async value => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
const encoder = new TextEncoder();
function toBase64(bytes) { let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte); return btoa(binary); }
function fromBase64(value) { const binary = atob(value); return Uint8Array.from(binary, c => c.charCodeAt(0)); }
async function derivePiiKey(env) {
  if (!env.EITAA_TOKEN) throw new Error("کلید رمزگذاری اطلاعات پرداخت تنظیم نشده است.");
  const master = await crypto.subtle.importKey("raw", encoder.encode(env.EITAA_TOKEN), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: encoder.encode("mamanyar-pii-v1"), info: encoder.encode("payment-personal-data") },
    master, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
  );
}
async function encryptPii(value, env) {
  const key = await derivePiiKey(env), iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(String(value || ""))));
  const combined = new Uint8Array(iv.length + cipher.length); combined.set(iv); combined.set(cipher, iv.length);
  return "v1." + toBase64(combined);
}
async function decryptPii(value, env) {
  if (!value || !String(value).startsWith("v1.")) return value || "";
  const packed = fromBase64(String(value).slice(3)), iv = packed.slice(0, 12), cipher = packed.slice(12);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await derivePiiKey(env), cipher);
  return new TextDecoder().decode(plain);
}
async function phoneLookup(phone, env) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(env.EITAA_TOKEN), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(phone)));
}
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
async async function ensureTables(db, env) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS mamanyar_payment_requests (
    id TEXT PRIMARY KEY, payer_name TEXT NOT NULL, phone TEXT NOT NULL,
    tracking_number TEXT NOT NULL, items_json TEXT NOT NULL, amount INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', access_hash TEXT NOT NULL,
    created_at TEXT NOT NULL, reviewed_at TEXT,
    phone_lookup TEXT, privacy_consent_at TEXT
  )`).run();
  try { await db.prepare("ALTER TABLE mamanyar_payment_requests ADD COLUMN phone_lookup TEXT").run(); } catch (_) {}
  try { await db.prepare("ALTER TABLE mamanyar_payment_requests ADD COLUMN privacy_consent_at TEXT").run(); } catch (_) {}
  if (env && env.EITAA_TOKEN) {
    const legacy = await db.prepare("SELECT id,payer_name,phone,tracking_number FROM mamanyar_payment_requests WHERE payer_name NOT LIKE 'v1.%' OR phone NOT LIKE 'v1.%' OR tracking_number NOT LIKE 'v1.%' LIMIT 100").all();
    for (const row of legacy.results || []) {
      const [payerEnc, phoneEnc, trackingEnc, lookup] = await Promise.all([
        encryptPii(row.payer_name, env), encryptPii(row.phone, env), encryptPii(row.tracking_number, env), phoneLookup(row.phone, env)
      ]);
      await db.prepare("UPDATE mamanyar_payment_requests SET payer_name=?,phone=?,tracking_number=?,phone_lookup=? WHERE id=?")
        .bind(payerEnc, phoneEnc, trackingEnc, lookup, row.id).run();
    }
  }
  await db.prepare(`CREATE TABLE IF NOT EXISTS mamanyar_entitlements (
    id INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT NOT NULL,
    entitlement_id TEXT NOT NULL, starts_at TEXT NOT NULL, expires_at TEXT NOT NULL,
    UNIQUE(request_id, entitlement_id)
  )`).run();
}
async function sendReceipt(env, message, file) {
  if (!env.EITAA_TOKEN || !env.EITAA_CHAT_ID) throw new Error("تنظیمات ربات ایتا کامل نیست.");
  const base = `https://eitaayar.ir/api/${encodeURIComponent(env.EITAA_TOKEN)}`;
  const form = new FormData();
  form.set("chat_id", env.EITAA_CHAT_ID);
  form.set("title", "رسید پرداخت مامان‌یار");
  form.set("caption", message);
  form.set("file", file, file.name || "mamanyar-receipt");
  const response = await fetch(base + "/sendFile", { method: "POST", body: form });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok !== true) throw new Error("ارسال رسید به ایتا ناموفق بود.");
}
function isAdmin(request, env) {
  const secret = request.headers.get("x-admin-secret") || "";
  return Boolean(env.ADMIN_KEY && secret.length >= 16 && secret === env.ADMIN_KEY);
}
async function submit(request, env) {
  const form = await request.formData();
  const file = form.get("receipt");
  const payer = String(form.get("payer_name") || "").trim().slice(0, 100);
  const phone = String(form.get("phone") || "").replace(/[^0-9+]/g, "").slice(0, 20);
  const tracking = String(form.get("tracking_number") || "").trim().slice(0, 80);
  const consent = String(form.get("privacy_consent") || "") === "true";
  if (!consent) return json({ error: "رضایت ارسال اطلاعات برای بررسی پرداخت ثبت نشده است." }, 400);
  if (!env.EITAA_TOKEN) return json({ error: "تنظیمات امن سرور پرداخت کامل نیست." }, 503);
  const planId = String(form.get("plan_id") || "").trim();
  let selected = [];
  try { selected = JSON.parse(String(form.get("items") || "[]")); } catch {}
  if (!file || typeof file.arrayBuffer !== "function" || !/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 1 || file.size > 5 * 1024 * 1024)
    return json({ error: "رسید باید تصویر JPG، PNG یا WebP و حداکثر ۵ مگابایت باشد." }, 400);
  if (payer.length < 2 || phone.length < 8)
    return json({ error: "نام و نام خانوادگی و شماره تماس الزامی است." }, 400);
  const chosen = planId ? [planId] : Array.isArray(selected) ? [...new Set(selected.map(x => String(x?.id || x)).slice(0, 10))] : [];
  if (!chosen.length || chosen.some(id => !CATALOG[id])) return json({ error: "بسته انتخاب‌شده معتبر نیست." }, 400);
  if (chosen.length > 1 && chosen.some(id => ["monthly","quarterly","six_months","yearly"].includes(id)))
    return json({ error: "اشتراک کامل را جداگانه ثبت کنید." }, 400);
  const items = chosen.map(id => ({ id, ...CATALOG[id] }));
  const subtotal = items.reduce((sum, item) => sum + item.price, 0);
  const amount = items.length >= 2 ? subtotal - Math.round(subtotal * 0.2) : subtotal;
  const id = crypto.randomUUID();
  const accessKey = hex(crypto.getRandomValues(new Uint8Array(32)));
  const accessHash = await hash(accessKey);
  const lookup = await phoneLookup(phone, env);
  const recent = await env.DB.prepare("SELECT id FROM mamanyar_payment_requests WHERE phone_lookup = ? AND status = 'pending' AND created_at > ? LIMIT 1")
    .bind(lookup, new Date(Date.now() - 60000).toISOString()).first();
  if (recent) return json({ error: "یک درخواست با همین شماره در حال بررسی است؛ کمی بعد دوباره تلاش کنید." }, 429);
  const now = new Date().toISOString();
  const meta = items.map(x => ({ id: x.id, title: x.title, price: x.price, days: x.days, accessType: x.accessType || "timed", grants: x.grants }));
  const [payerEnc, phoneEnc, trackingEnc] = await Promise.all([
    encryptPii(payer, env), encryptPii(phone, env), encryptPii(tracking, env)
  ]);
  await env.DB.prepare("INSERT INTO mamanyar_payment_requests (id,payer_name,phone,tracking_number,items_json,amount,status,access_hash,created_at,phone_lookup,privacy_consent_at) VALUES (?,?,?,?,?,?,'pending',?,?,?,?)")
    .bind(id, payerEnc, phoneEnc, trackingEnc, JSON.stringify(meta), amount, accessHash, now, lookup, now).run();
  const message = [
    "🧾 درخواست پرداخت جدید مامان‌یار",
    `شناسه: ${id}`,
    `نام پرداخت‌کننده: ${esc(payer)}`,
    `شماره تماس: ${esc(phone)}`,
    tracking ? `شماره پیگیری: ${esc(tracking)}` : "شماره پیگیری: ثبت نشده",
    `بسته: ${meta.map(x => esc(x.title)).join("، ")}`,
    `مبلغ: ${amount.toLocaleString("fa-IR")} تومان`,
    "وضعیت: در انتظار بررسی و تأیید مدیر"
  ].join("\n");
  try { await sendReceipt(env, message, file); }
  catch {
    await env.DB.prepare("DELETE FROM mamanyar_payment_requests WHERE id = ?").bind(id).run();
    return json({ error: "ارسال رسید به ایتا انجام نشد؛ درخواست ثبت نشد. تنظیمات ربات را بررسی کنید." }, 502);
  }
  return json({ ok: true, requestId: id, accessKey, status: "pending", amount });
}
async function getStatus(url, env) {
  const key = url.searchParams.get("key") || "";
  if (!/^[a-f0-9]{64}$/.test(key)) return json({ entitlements: [] });
  const accessHash = await hash(key);
  const result = await env.DB.prepare(
    "SELECT e.entitlement_id AS id,e.starts_at AS startsAt,e.expires_at AS expiresAt FROM mamanyar_entitlements e JOIN mamanyar_payment_requests p ON p.id=e.request_id WHERE p.access_hash=? AND p.status='approved' AND e.expires_at>?"
  ).bind(accessHash, new Date().toISOString()).all();
  return json({ entitlements: result.results || [] });
}
async function adminGet(request, env) {
  if (!isAdmin(request, env)) return json({ error: "رمز مدیریت معتبر نیست." }, 401);
  const result = await env.DB.prepare("SELECT id,payer_name,phone,tracking_number,items_json,amount,status,created_at FROM mamanyar_payment_requests ORDER BY created_at DESC LIMIT 100").all();
  const requests = await Promise.all((result.results || []).map(async row => ({
    ...row,
    payer_name: await decryptPii(row.payer_name, env),
    phone: await decryptPii(row.phone, env),
    tracking_number: await decryptPii(row.tracking_number, env),
    items: JSON.parse(row.items_json || "[]")
  })));
  return json({ requests });
}
async function adminPost(request, env) {
  if (!isAdmin(request, env)) return json({ error: "رمز مدیریت معتبر نیست." }, 401);
  let body; try { body = await request.json(); } catch { return json({ error: "درخواست نامعتبر است." }, 400); }
  const id = String(body.id || ""), action = String(body.action || "");
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["approve","reject"].includes(action)) return json({ error: "درخواست نامعتبر است." }, 400);
  const row = await env.DB.prepare("SELECT * FROM mamanyar_payment_requests WHERE id=?").bind(id).first();
  if (!row) return json({ error: "درخواست پیدا نشد." }, 404);
  if (row.status !== "pending") return json({ error: "این درخواست قبلاً بررسی شده است." }, 409);
  const now = new Date();
  const changed = await env.DB.prepare("UPDATE mamanyar_payment_requests SET status=?,reviewed_at=? WHERE id=? AND status='pending'")
    .bind(action === "approve" ? "approved" : "rejected", now.toISOString(), id).run();
  if (!(changed.meta?.changes > 0)) return json({ error: "این درخواست هم‌اکنون بررسی شده است." }, 409);
  if (action === "approve") {
    const items = JSON.parse(row.items_json || "[]");
    const statements = [];
    for (const item of items) for (const grant of item.grants || []) {
      const starts = now;
      // خریدهای مستقلِ آموزشی و بسته‌های غذایی دائمی‌اند؛ اشتراک‌ها و خدمات زمان‌دار تاریخ انقضا دارند.
      const expiresAt = item.accessType === "permanent"
        ? "9999-12-31T23:59:59.999Z"
        : new Date(starts.getTime() + Number(item.days || 30) * 86400000).toISOString();
      statements.push(env.DB.prepare("INSERT OR IGNORE INTO mamanyar_entitlements (request_id,entitlement_id,starts_at,expires_at) VALUES (?,?,?,?)")
        .bind(id, grant, starts.toISOString(), expiresAt));
    }
    if (statements.length) await env.DB.batch(statements);
  }
  return json({ ok: true, status: action === "approve" ? "approved" : "rejected" });
}
export async function onRequest({ request, env }) {
  const origin = request.headers.get("Origin") || "";
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: {
    "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, x-admin-secret", "access-control-max-age": "86400", "vary": "Origin"
  }});
  if (!env.DB) return json({ error: "پایگاه داده هیلافود در دسترس نیست." }, 503);
  try {
    await ensureTables(env.DB, env);
    const url = new URL(request.url);
    if (request.method === "POST" && request.headers.get("content-type")?.includes("multipart/form-data")) return submit(request, env);
    if (request.method === "GET" && url.searchParams.has("key")) return getStatus(url, env);
    if (request.method === "GET") return adminGet(request, env);
    if (request.method === "POST") return adminPost(request, env);
    return json({ error: "روش درخواست پشتیبانی نمی‌شود." }, 405);
  } catch (error) {
    return json({ error: error?.message || "خطای داخلی سرور." }, 500);
  }
}
