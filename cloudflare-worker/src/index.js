const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
};

function response(data, status, origin) {
  const headers = new Headers(JSON_HEADERS);
  if (origin) {
    headers.set("access-control-allow-origin", origin);
    headers.set("vary", "Origin");
    headers.set("access-control-allow-methods", "POST, OPTIONS");
    headers.set("access-control-allow-headers", "Content-Type");
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function clean(value, max = 1800) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function required(value, max) {
  const result = clean(value, max);
  if (!result) throw new Error("لطفاً همه فیلدهای ضروری را تکمیل کنید.");
  return result;
}

async function verifyTurnstile(token, secret, ip) {
  if (!token || !secret) return false;
  const form = new FormData();
  form.set("secret", secret);
  form.set("response", token);
  if (ip) form.set("remoteip", ip);
  const result = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  });
  if (!result.ok) return false;
  const data = await result.json();
  return data.success === true;
}

function safeJson(value) {
  // Keep customer-supplied backticks from terminating the Markdown code fence.
  return JSON.stringify(value, null, 2).replace(/`/g, "\\u0060");
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowedOrigin = env.ALLOWED_ORIGIN || "";

    if (!allowedOrigin || origin !== allowedOrigin) {
      return response({ ok: false, error: "Origin is not allowed." }, 403);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": allowedOrigin,
          "access-control-allow-methods": "POST, OPTIONS",
          "access-control-allow-headers": "Content-Type",
          "access-control-max-age": "86400",
          "vary": "Origin",
        },
      });
    }

    if (request.method !== "POST") {
      return response({ ok: false, error: "Method not allowed." }, 405, allowedOrigin);
    }

    const contentType = request.headers.get("Content-Type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return response({ ok: false, error: "JSON is required." }, 415, allowedOrigin);
    }

    let input;
    try {
      const rawBody = await request.text();
      if (rawBody.length > 20000) {
        return response({ ok: false, error: "Request is too large." }, 413, allowedOrigin);
      }
      input = JSON.parse(rawBody);
    } catch (error) {
      if (error instanceof SyntaxError) {
        return response({ ok: false, error: "Invalid JSON." }, 400, allowedOrigin);
      }
      return response({ ok: false, error: "Could not read request." }, 400, allowedOrigin);
    }

    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return response({ ok: false, error: "Invalid request data." }, 400, allowedOrigin);
    }

    // Honeypot: real visitors should leave this field empty.
    if (clean(input.website_confirm, 200)) {
      return response({ ok: true, message: "درخواست ثبت شد." }, 200, allowedOrigin);
    }

    const captchaOK = await verifyTurnstile(
      clean(input.turnstileToken, 2048),
      env.TURNSTILE_SECRET_KEY,
      request.headers.get("CF-Connecting-IP"),
    );
    if (!captchaOK) {
      return response({ ok: false, error: "تأیید امنیتی ناموفق بود. دوباره تلاش کنید." }, 400, allowedOrigin);
    }

    let order;
    try {
      order = {
        customer: required(input.customer, 90),
        instagram: required(input.instagram, 80),
        website: clean(input.website, 300),
        brand: required(input.brand, 100),
        type: required(input.type, 100),
        industry: clean(input.industry, 100),
        primary: clean(input.primary, 20),
        secondary: clean(input.secondary, 20),
        background: clean(input.background, 20),
        otherColors: clean(input.otherColors, 180),
        description: required(input.description, 1800),
        style: clean(input.style, 800),
        extra: clean(input.extra, 800),
        price: 1000000,
        status: "جدید",
        submittedAt: new Date().toISOString(),
      };
    } catch (error) {
      return response({ ok: false, error: error.message }, 400, allowedOrigin);
    }

    if (!env.GITHUB_TOKEN || !env.GITHUB_OWNER || !env.GITHUB_REPO) {
      return response({ ok: false, error: "سرویس سفارش هنوز پیکربندی نشده است." }, 503, allowedOrigin);
    }

    const titleBrand = order.brand.replace(/[\r\n]/g, " ").slice(0, 70);
    const issueTitle = "سفارش جدید طراحی لوگو | " + titleBrand;
    const issueBody = [
      "## سفارش جدید AXT LOGO STUDIO",
      "",
      "این Issue به‌صورت خودکار از فرم سفارش سایت ایجاد شده است.",
      "",
      "```json",
      safeJson(order),
      "```",
      "",
      "> اطلاعات این Issue خصوصی است و باید فقط در مخزن Private نگهداری شود.",
    ].join("\n");

    const issueResponse = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(env.GITHUB_OWNER)}/${encodeURIComponent(env.GITHUB_REPO)}/issues`,
      {
        method: "POST",
        headers: {
          "accept": "application/vnd.github+json",
          "authorization": `Bearer ${env.GITHUB_TOKEN}`,
          "x-github-api-version": "2022-11-28",
          "content-type": "application/json",
          "user-agent": "AXT-Logo-Studio-Order-Worker",
        },
        body: JSON.stringify({ title: issueTitle, body: issueBody }),
      },
    );

    if (!issueResponse.ok) {
      // Do not return GitHub's response body: it may contain internal details.
      return response({ ok: false, error: "ثبت سفارش در مخزن انجام نشد. کمی بعد دوباره تلاش کنید." }, 502, allowedOrigin);
    }

    const issue = await issueResponse.json();
    return response({
      ok: true,
      orderId: "AXT-" + String(issue.number).padStart(5, "0"),
      message: "سفارش شما با موفقیت ثبت شد.",
    }, 201, allowedOrigin);
  },
};
