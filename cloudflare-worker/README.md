# درگاه امن سفارش AXT LOGO STUDIO

این Worker اطلاعات فرم را دریافت می‌کند و برای هر سفارش یک GitHub Issue در مخزن **خصوصی** ایجاد می‌کند. هیچ توکن یا رمز GitHub در سایت عمومی قرار نمی‌گیرد.

## معماری

1. سایت GitHub Pages فرم را نمایش می‌دهد.
2. Cloudflare Worker درخواست را دریافت می‌کند، Origin را بررسی می‌کند و Cloudflare Turnstile را اعتبارسنجی می‌کند.
3. Worker با یک Fine-grained Personal Access Token محدودشده، Issue را در مخزن خصوصی می‌سازد.
4. مدیر فقط از طریق مخزن خصوصی GitHub سفارش‌ها را می‌بیند.

## ۱. ساخت مخزن خصوصی

در GitHub یک مخزن جدید با این نام بسازید:

`axt-logo-orders-private`

Visibility باید حتماً **Private** باشد. Issues را در تنظیمات مخزن فعال نگه دارید. مخزن فعلی سایت را خصوصی نکنید، چون GitHub Pages عمومی سایت به آن وابسته است.

## ۲. ساخت توکن محدود GitHub

از Settings → Developer settings → Personal access tokens → Fine-grained tokens یک توکن بسازید:

- Repository access: فقط `axt-logo-orders-private`
- Repository permissions: **Issues: Read and write**
- دسترسی Contents لازم نیست.
- توکن را فقط به‌عنوان GitHub Actions Secret با نام `GH_ORDERS_TOKEN` ذخیره کنید؛ Workflow آن را به Secret سمت Worker با نام `GITHUB_TOKEN` منتقل می‌کند.
- توکن را در فایل‌های سایت، GitHub Pages، کد عمومی یا چت قرار ندهید.

## ۳. ساخت Cloudflare Turnstile

در داشبورد Cloudflare یک Turnstile widget بسازید و دامنه `ebidarya630-bit.github.io` را مجاز کنید. دو مقدار دریافت می‌کنید:
- Site key: عمومی است و بعداً در فرم سایت قرار می‌گیرد.
- Secret key: محرمانه است و به‌عنوان GitHub Actions Secret با نام `TURNSTILE_SECRET_KEY` ذخیره می‌شود؛ Workflow آن را به Worker منتقل می‌کند.

## ۴. تنظیم Worker

فایل `wrangler.toml` مقادیر عمومی اولیه را دارد. برای انتشار خودکار از GitHub Actions استفاده می‌کنیم. در Cloudflare یک API Token بسازید که دسترسی **Workers Scripts: Edit** و **Account Settings: Read** داشته باشد. سپس در مخزن عمومی سایت از Settings → Secrets and variables → Actions این چهار Repository Secret را اضافه کنید:

- `CLOUDFLARE_API_TOKEN` = توکن API کلادفلر
- `CLOUDFLARE_ACCOUNT_ID` = شناسه اکانت Cloudflare
- `GH_ORDERS_TOKEN` = توکن محدود GitHub مرحله ۲
- `TURNSTILE_SECRET_KEY` = Secret key مرحله ۳

پس از افزودن هر چهار Secret، از Actions → Deploy AXT order Worker → Run workflow را اجرا کنید. فایل `cloudflare-worker/wrangler.toml` نام Worker را `axt-logo-orders` تنظیم می‌کند.

مقادیر عمومی `ALLOWED_ORIGIN`، `GITHUB_OWNER` و `GITHUB_REPO` از قبل در `wrangler.toml` تنظیم شده‌اند. Workflow پس از Deploy، دو Secret محرمانه را مستقیماً به Worker منتقل می‌کند؛ لازم نیست آن‌ها را در فایل‌های پروژه یا کد سایت قرار دهید.

پس از Deploy، آدرس Worker شبیه `https://axt-logo-orders.<your-subdomain>.workers.dev` خواهد بود.

## ۵. اتصال فرم سایت

فایل `config.js` در ریشه سایت برای تنظیمات عمومی فرم آماده شده است. پس از Deploy موفق Worker و ساخت Turnstile، این دو مقدار را در آن قرار دهید:

```js
window.AXT_ORDER_API_URL = "https://axt-logo-orders.<your-subdomain>.workers.dev";
window.AXT_TURNSTILE_SITE_KEY = "PUBLIC_TURNSTILE_SITE_KEY";
window.AXT_ADMIN_ISSUES_URL = "https://github.com/ebidarya630-bit/axt-logo-orders-private/issues";
```

Site key عمومی است؛ Secret key هرگز نباید در `config.js` باشد. لینک مدیر نیز فقط به صفحه Issues مخزن خصوصی اشاره می‌کند. پس از Commit این تغییر، فرم سفارش به Worker متصل می‌شود و دکمه ورود مدیر به فهرست سفارش‌ها می‌رود. تا قبل از تکمیل تنظیمات، فرم فعلی در حالت محلی باقی می‌ماند و سفارش را خودکار به مدیر نمی‌رساند.

## نکات امنیتی

- مخزن سفارش‌ها باید Private بماند.
- هیچ‌وقت `GITHUB_TOKEN` یا `TURNSTILE_SECRET_KEY` را در فایل‌های سایت قرار ندهید.
- در Cloudflare برای مسیر Worker یک Rate Limit مناسب تنظیم کنید.
- اطلاعات مشتری فقط پس از اعتبارسنجی Turnstile به GitHub ارسال می‌شود.
- Worker فقط درخواست POST از Origin مجاز را می‌پذیرد.
- پاسخ Worker آدرس خصوصی Issue را به مشتری نشان نمی‌دهد.

## تست

پس از تنظیم مقادیر، یک سفارش آزمایشی با اطلاعات غیرواقعی ثبت کنید و بررسی کنید که:
1. پاسخ Worker موفق باشد.
2. یک Issue در مخزن خصوصی ایجاد شود.
3. هیچ Issue حاوی اطلاعات مشتری در مخزن عمومی سایت ساخته نشده باشد.
