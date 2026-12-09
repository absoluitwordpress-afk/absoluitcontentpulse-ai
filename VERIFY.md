# Verify real data before going to production

Run these after deploying. Each check compares ContentPulse with a ground-truth source.

## 1. Crawler (absoluit.com)
Public sitemap currently lists 3 child sitemaps: `post-sitemap.xml` (36 URLs), `page-sitemap.xml` (65), `category-sitemap.xml`.
- Website Analyzer → "up to 120 pages" → Crawl. Expect roughly 100 pages (more with categories; use 250 to get all).
- Posts live at `/slug/` (not `/blog/`); they should show as type **BLOG** (taken from `post-sitemap.xml`).
- Open 2–3 pages in the inspector and compare Title / H1 / meta description with "View source" on the live page.
- Known junk URLs in your sitemap to expect flagged: `/__trashed-2/`, `/contact-old/`, `/blog-old/`, `/product-profile-sample/`.

## 2. Google Analytics 4
- Integrations → Connect Google → choose property → Save & sync.
- In GA4 → Reports → Traffic acquisition, set range = last 30 days. Compare **Sessions** and **Views** with Dashboard “Sessions (30d)” / “Page views (30d)”. Small differences (±1–2%) can come from timezone/day boundaries.
- Supabase → SQL: `select sum(sessions), sum(views) from traffic_metrics where date >= current_date - 30;`

## 3. Search Console
- GSC → Performance → last 28 days → compare **Clicks** and **Impressions** with the SEO Opportunities header (GSC data ends ~3 days ago).
- Spot-check 3 queries: position and impressions should match GSC.

## 4. AI
- AI Recommendations → Generate. Every number in the “evidence” box must exist in your SEO/Analytics pages. If you see a number you can't find, tell me — that's a bug.
- Settings → fill the brand profile first, otherwise output is generic.

## 5. WordPress
- Connect → Import posts: count should match Posts → All Posts (Published) in wp-admin.
- Blog Writer → "WordPress draft": a draft should appear in wp-admin (never publish live while testing).

## 6. Leads
- Submit a test lead to the webhook URL (Lead Attribution page) with curl; it should appear instantly.
