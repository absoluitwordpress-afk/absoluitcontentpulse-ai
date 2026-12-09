# Absoluit ContentPulse AI

Marketing-intelligence platform: crawls your website, audits SEO, pulls Google Analytics 4 and Search Console data, and uses Claude to recommend and write blog posts and social posts. Everything shown in the UI comes from your real data — empty states are shown until data exists.

## What is real
| Module | How it works |
|---|---|
| Auth & workspaces | Supabase Auth (email/password). Each signup gets a workspace; roles owner/admin/editor/viewer enforced by Postgres RLS. |
| Website Analyzer | Edge Function `crawl-website`: robots.txt, sitemap(s), link discovery, per-page SEO audit. SSRF-protected (DNS-resolved IP check on every redirect hop). |
| Dashboard / SEO / Content Hub | GA4 + Search Console via Google OAuth (`google` function). Scores are computed from real metrics; nothing is invented. |
| AI Recommendations, Blog Writer, Social Studio | Anthropic Claude (`ai-generate`), grounded in your crawl, GSC queries and brand profile. |
| WordPress | Application-Password auth; import posts, send AI articles as draft/publish (`wordpress`). |
| LinkedIn / Facebook Pages | OAuth + real posting (`social-oauth`). Instagram: caption generation only (API needs media). |
| Competitors | Public sitemap + article sampling + AI gap analysis (`competitor-analyze`). No fake traffic estimates. |
| Leads | Public webhook (`lead-webhook`), CSV import, manual entry; attribution by page/channel. |
| Reports | PDF/CSV built client-side from the data above. |

## Stack
React 19 + Vite + TypeScript + Tailwind · Supabase (Postgres, Auth, Edge Functions / Deno) · Anthropic API.

## Local development
```bash
cp .env.example .env     # fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

## Going live
See **DEPLOY.md** for the complete step-by-step (Supabase, secrets, Google/LinkedIn/Meta apps, hosting).
