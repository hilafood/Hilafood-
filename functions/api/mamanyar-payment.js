const OFFERS = {
  monthly: { title: "اشتراک ماهانه مامان‌یار", amount: 299000, days: 30 },
  quarterly: { title: "اشتراک سه‌ماهه مامان‌یار", amount: 799000, days: 90 },
  six_months: { title: "اشتراک شش‌ماهه مامان‌یار", amount: 1399000, days: 180 },
  yearly: { title: "اشتراک یک‌ساله مامان‌یار", amount: 2499000, days: 365 },
  'foodpack_6-7': { title: "بسته غذایی ۶ تا ۷ ماه", amount: 99000, days: 30 },
  'foodpack_8-9': { title: "بسته غذایی ۸ تا ۹ ماه", amount: 99000, days: 30 },
  'foodpack_10-11': { title: "بسته غذایی ۱۰ تا ۱۱ ماه", amount: 99000, days: 30 },
  'foodpack_12+': { title: "بسته غذایی ۱۲ ماه به بالا", amount: 99000, days: 30 },
  growth: { title: "بخش تکامل کودک", amount: 149000, days: 30 },
  chef: { title: "دستیار هوشمند آشپز", amount: 199000, days: 30 },
  menuchin: { title: "منوچین", amount: 149000, days: 30 },
  meal_plan: { title: "برنامه غذا", amount: 149000, days: 30 }
};

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };
const APP_ORIGIN = "https://hilafood.github.io";
const RETURN_URL = "https://hilafood.github.io/hamrah-madar-koodak/";

function response(data, status = 200, origin = APP_ORIGIN) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...JSON_HEADERS,
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    }
  });
}

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\\+/g, "-").replace(/\\//g, "_");
}

function fromBase64url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

async function sign(payload, secret) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const data = new TextEncoder().encode(JSON.stringify(payload));
  return base64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, data)));
}

async function verifySignature(payloadPart, signature, secret) {
  const expected = await sign(JSON.parse(new TextDecoder().decode(fromBase64url(payloadPart))), secret);
  return expected === signature;
}

function encodePayload(payload) {
  return base64url(new TextEncoder().encode(JSON.stringify(payload)));
}

function decodePayload(value) {
  return JSON.parse(new TextDecoder().decode(fromBase64url(value)));
}

async function notifyEitaa(env, text) {
  if (!env.EITAA_TOKEN || !env.EITAA_CHAT_ID) {
    throw new Error("تنظیمات ربات ایتا موجود نیست.");
  }
  const endpoint = `https://eitaayar.ir/api/${encodeURIComponent(env.EITAA_TOKEN)}/sendMessage`;
  const result = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: env.EITAA_CHAT_ID, text })
  });
  const data = await result.json();
  if (!result.ok || data?.ok !== true) throw new Error("ارسال اعلان ایتا ناموفق بود.");
}

async function callback(request, env) {
  const url = new URL(request.url);
  const authority = url.searchParams.get("Authority");
  const status = url.searchParams.get("Status");
  const state = url.searchParams.get("state");
  const fail = new URL(RETURN_URL);
  fail.searchParams.set("mamanyar_payment", "failed");

  try {
    if (status !== "OK" || !authority || !state || !env.MAMANYAR_PAYMENT_SECRET) {
      return Response.redirect(fail.toString(), 302);
    }
    const [payloadPart, signature] = state.split(".");
    if (!payloadPart || !signature || !(await verifySignature(payloadPart, signature, env.MAMANYAR_PAYMENT_SECRET))) {
      return Response.redirect(fail.toString(), 302);
    }
    const payload = decodePayload(payloadPart);
    if (!payload || payload.exp < Date.now() || payload.exp > Date.now() + 20 * 60 * 1000) {
      return Response.redirect(fail.toString(), 302);
    }
    const offer = OFFERS[payload.offer];
    if (!offer || offer.amount !== payload.amount || !payload.order) {
      return Response.redirect(fail.toString(), 302);
    }

    const verifyResponse = await fetch("https://api.zarinpal.com/pg/v4/payment/verify.json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        merchant_id: env.ZARINPAL_MERCHANT_ID,
        amount: offer.amount * 10,
        authority
      })
    });
    const verified = await verifyResponse.json();
    if (!verifyResponse.ok || ![100, 101].includes(verified?.data?.code)) {
      return Response.redirect(fail.toString(), 302);
    }

    const refId = String(verified.data.ref_id || "");
    await notifyEitaa(env,
      "✅ پرداخت آنلاین مامان‌یار\n" +
      `محصول: ${offer.title}\nمبلغ: ${offer.amount.toLocaleString("fa-IR")} تومان\n` +
      `کد پیگیری زرین‌پال: ${refId}\nشناسه سفارش: ${payload.order}\n` +
      `مدت: ${offer.days} روز\nتوجه: فعال‌سازی دسترسی باید در سامانه مامان‌یار ثبت شود.`
    );

    const success = new URL(RETURN_URL);
    success.searchParams.set("mamanyar_payment", "success");
    success.searchParams.set("ref", refId);
    success.searchParams.set("order", payload.order);
    return Response.redirect(success.toString(), 302);
  } catch {
    return Response.redirect(fail.toString(), 302);
  }
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  if (request.method === "GET" && (url.searchParams.has("Authority") || url.searchParams.has("state"))) {
    return callback(request, env);
  }

  const origin = request.headers.get("Origin") || "";
  if (origin !== APP_ORIGIN) return response({ error: "مبدأ درخواست مجاز نیست." }, 403, APP_ORIGIN);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: {
      "Access-Control-Allow-Origin": APP_ORIGIN,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    }});
  }
  if (request.method !== "POST") return response({ error: "روش درخواست مجاز نیست." }, 405);

  if (!env.ZARINPAL_MERCHANT_ID || !env.MAMANYAR_PAYMENT_SECRET) {
    return response({ error: "تنظیمات امن درگاه کامل نیست." }, 500);
  }

  try {
    const body = await request.json();
    const offer = OFFERS[body.offer];
    if (!offer) return response({ error: "بسته انتخاب‌شده معتبر نیست." }, 400);

    const order = crypto.randomUUID();
    const payload = {
      offer: body.offer,
      amount: offer.amount,
      order,
      exp: Date.now() + 15 * 60 * 1000
    };
    const payloadPart = encodePayload(payload);
    const state = payloadPart + "." + await sign(payload, env.MAMANYAR_PAYMENT_SECRET);
    const callbackUrl = new URL("/api/mamanyar-payment", url.origin);
    callbackUrl.searchParams.set("state", state);

    const paymentResponse = await fetch("https://api.zarinpal.com/pg/v4/payment/request.json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        merchant_id: env.ZARINPAL_MERCHANT_ID,
        amount: offer.amount * 10,
        callback_url: callbackUrl.toString(),
        description: offer.title,
        metadata: { order_id: order }
      })
    });
    const result = await paymentResponse.json();
    if (!paymentResponse.ok || result?.data?.code !== 100 || !result?.data?.authority) {
      return response({ error: "ساخت درخواست پرداخت در زرین‌پال ناموفق بود." }, 502);
    }
    return response({
      success: true,
      paymentUrl: "https://www.zarinpal.com/pg/StartPay/" + result.data.authority,
      order
    });
  } catch {
    return response({ error: "درخواست پرداخت قابل پردازش نیست." }, 400);
  }
}
