# Going live — step by step

Estimated time: 45–90 minutes (most of it is creating the Google/Meta/LinkedIn developer apps). You can go live with only steps 1–5 and add the integrations later.

## 1. Create the Supabase project
1. https://supabase.com → New project (pick a region near your users; save the DB password).
2. **SQL Editor** → run, in this order:
   1. `supabase/migrations/20261130000000_init_schema.sql`
   2. `supabase/migrations/20261202000000_production_hardening.sql`
   (or with the CLI: `supabase link --project-ref <ref>` then `supabase db push`).
3. **Project Settings → API**: copy the *Project URL*, the *anon key* (frontend) — the service-role key stays secret and is injected into Edge Functions automatically.

## 2. Auth settings (Authentication → URL Configuration)
- **Site URL**: your live app URL, e.g. `https://contentpulse.absoluit.com`
- **Redirect URLs**: add the same URL (and `http://localhost:5173` for local dev).
- For a SaaS, keep "Confirm email" ON and configure custom SMTP (Authentication → SMTP) — the default Supabase mailer is rate-limited.

## 3. Deploy the Edge Functions
```bash
npm i -g supabase            # or: brew install supabase/tap/supabase
supabase login
supabase link --project-ref <your-project-ref>

# Secrets (never commit them). Minimum to get AI + crawler working:
supabase secrets set ENCRYPTION_KEY="$(openssl rand -base64 48)" \
                     ANTHROPIC_API_KEY="sk-ant-..." \
                     ANTHROPIC_MODEL="claude-sonnet-5-5"

supabase functions deploy crawl-website ai-generate wordpress google social-oauth competitor-analyze
supabase functions deploy lead-webhook --no-verify-jwt
```
> ⚠️ Keep `ENCRYPTION_KEY` safe and never change it afterwards — it decrypts every stored OAuth token / WordPress password. If lost, users simply reconnect their integrations.

## 4. Deploy the frontend (Vercel or Netlify)
- Build command `npm run build` · Output directory `dist`
- Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- SPA routing is already handled (`vercel.json`, `public/_redirects`).
- Attach your domain, then update the Supabase Site URL (step 2).

## 5. First run
1. Open the app → **Create account** (this auto-creates your workspace).
2. **Settings** → fill the brand profile (voice, audience, offerings) — the AI uses it in every output.
3. **Website Analyzer** → add `absoluit.com` → crawl starts automatically.
4. **AI Recommendations** → Generate.

## 6. Google Analytics 4 + Search Console (real traffic data)
1. https://console.cloud.google.com → new project → **APIs & Services → Library**, enable: *Google Analytics Data API*, *Google Analytics Admin API*, *Google Search Console API*.
2. **OAuth consent screen**: External; add scopes `analytics.readonly` and `webmasters.readonly`; add your Google account(s) as **Test users**. (To let any customer connect, you must submit the app for Google verification — these are sensitive scopes. Until then ≤100 test users.)
3. **Credentials → OAuth client ID → Web application**; Authorized redirect URI: `https://<your-app-domain>/integrations/callback`
4. ```bash
   supabase secrets set GOOGLE_OAUTH_CLIENT_ID=... GOOGLE_OAUTH_CLIENT_SECRET=... \
                        GOOGLE_REDIRECT_URI=https://<your-app-domain>/integrations/callback
   ```
5. In the app: **Integrations Hub → Connect Google**, pick the GA4 property + Search Console site + website, “Save & run first sync”. Press **Sync now** (or schedule it, see below) to refresh.

## 7. WordPress
In WordPress: Users → Profile → **Application Passwords** → create one. In the app: Integrations Hub → WordPress → site URL, username, application password. (If your host strips the Authorization header — some Apache/CGI setups do — add `SetEnvIf Authorization "(.*)" HTTP_AUTHORIZATION=$1` to `.htaccess`.)

## 8. LinkedIn / Facebook / Instagram (optional)
- **LinkedIn**: https://developer.linkedin.com → create app → add products *Sign In with LinkedIn using OpenID Connect* and *Share on LinkedIn* → redirect URL as above → `supabase secrets set LINKEDIN_CLIENT_ID=... LINKEDIN_CLIENT_SECRET=...`
- **Meta**: https://developers.facebook.com → create a Business app → add *Facebook Login* → redirect URI as above → `supabase secrets set META_APP_ID=... META_APP_SECRET=...`. While the app is in Development mode only app admins/testers can connect; posting for other users needs Meta App Review (`pages_manage_posts`, `instagram_content_publish`).

## 9. Capture leads from your website
Lead Attribution page shows your private webhook URL. Post JSON `{name,email,page_url,source,value}` to it from your contact form (WordPress: Contact Form 7 / WPForms webhook add-ons, Zapier, etc.).

## 10. Optional: automatic daily sync
Supabase SQL Editor (needs the `pg_cron` and `pg_net` extensions) — or simply press **Sync now**. A scheduled sync needs a service-account style caller; the simplest production approach is a small cron (GitHub Actions) that signs in as a service user and calls the `google` function with `{action:"sync"}`. Ask if you want this added.

## Notes & limits (be aware)
- Crawling runs in the background inside the Edge Function with a ~110 s budget; the default is 120 pages per run (max 250 via `MAX_CRAWL_PAGES_PER_DOMAIN`). Re-run to continue on bigger sites.
- GA4/GSC sync pulls the last 90 days (traffic), 28 days (page + query data). GSC data lags ~3 days.
- “Sessions/Page views” KPIs are sums of daily values; GA4 “users” can’t be summed across days, so it isn’t shown as a headline KPI.
- Instagram: the API cannot publish text-only posts, so captions are copy/schedule only.
- Calendar entries are a planning tool; they do not auto-publish at the scheduled time.
- The crawler blocks private/internal addresses, but like any fetch-by-URL feature it should sit behind login (it does) and you should keep signups controlled.
