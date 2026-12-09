import { HttpError, json, serveWithErrors } from '../_shared/cors.ts';
import { logUsage, requireMember } from '../_shared/auth.ts';
import { assertPublicUrl, safeFetch } from '../_shared/ssrf.ts';
import { detectCms, extractPage } from '../_shared/seo.ts';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const HARD_MAX = Number(Deno.env.get('MAX_CRAWL_PAGES_PER_DOMAIN') || 250);
const CONCURRENCY = Number(Deno.env.get('CRAWLER_CONCURRENCY_LIMIT') || 4);
const TIME_BUDGET_MS = 110_000;

function parseRobots(txt: string): { disallow: string[]; sitemaps: string[] } {
  const disallow: string[] = [];
  const sitemaps: string[] = [];
  let applies = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.split('#')[0].trim();
    const [k, ...rest] = line.split(':');
    const v = rest.join(':').trim();
    const key = k.toLowerCase();
    if (key === 'user-agent') applies = v === '*' || /absoluit/i.test(v);
    else if (key === 'disallow' && applies && v) disallow.push(v);
    else if (key === 'sitemap' && v) sitemaps.push(v);
  }
  return { disallow, sitemaps };
}

function allowed(path: string, disallow: string[]) {
  return !disallow.some((d) => path.startsWith(d.replace(/\*.*$/, '')));
}

const HINTS = new Map<string, 'blog' | 'category' | 'product'>();

async function readSitemap(url: string, depth = 0, out: Set<string> = new Set()): Promise<Set<string>> {
  if (depth > 2 || out.size > 2000) return out;
  try {
    const r = await safeFetch(url, { maxBytes: 5_000_000 });
    if (r.status !== 200) return out;
    const locs = [...r.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, '&'));
    if (/<sitemapindex/i.test(r.text)) {
      for (const child of locs.slice(0, 8)) await readSitemap(child, depth + 1, out);
    } else {
      const hint = /post|blog|news|article/i.test(url) ? 'blog' : /categor|tag/i.test(url) ? 'category' : /product/i.test(url) ? 'product' : undefined;
      for (const l of locs) { out.add(l); if (hint) HINTS.set(l, hint); }
    }
  } catch { /* ignore unreachable sitemap */ }
  return out;
}

const SKIP_EXT = /\.(jpe?g|png|gif|webp|svg|ico|pdf|zip|mp4|mp3|css|js|xml|json|woff2?|ttf)(\?|$)/i;

async function runCrawl(db: ReturnType<typeof import('../_shared/auth.ts').serviceClient>, jobId: string, site: Record<string, string>, limit: number, onlyUrl?: string) {
  const started = Date.now();
  const errors: { url: string; error: string }[] = [];
  let processed = 0;
  try {
    await db.from('website_crawl_jobs').update({ status: 'running', started_at: new Date().toISOString() }).eq('id', jobId);
    await db.from('websites').update({ status: 'crawling' }).eq('id', site.id);
    const base = new URL(site.base_url);
    const origin = base.origin;

    // robots + sitemap discovery
    let disallow: string[] = [];
    let sitemapUrl: string | null = null;
    let robotsStatus = 'not found';
    const queue: string[] = [];
    if (onlyUrl) {
      queue.push(onlyUrl);
    } else {
      try {
        const rob = await safeFetch(`${origin}/robots.txt`);
        if (rob.status === 200 && !/<html/i.test(rob.text.slice(0, 200))) {
          const parsed = parseRobots(rob.text);
          disallow = parsed.disallow;
          robotsStatus = disallow.length ? `Found (${disallow.length} disallow rules)` : 'Found (all allowed)';
          if (parsed.sitemaps[0]) sitemapUrl = parsed.sitemaps[0];
        }
      } catch { /* ignore */ }
      const sm = new Set<string>();
      for (const candidate of [...new Set([sitemapUrl, `${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`, `${origin}/wp-sitemap.xml`].filter(Boolean) as string[])]) {
        const found = await readSitemap(candidate);
        if (found.size) {
          found.forEach((u) => sm.add(u));
          sitemapUrl = candidate;
          break;
        }
      }
      if (!sm.size) sitemapUrl = null;
      queue.push(base.toString(), ...[...sm]);
    }

    const seen = new Set<string>();
    const norm = (u: string) => { const x = new URL(u); x.hash = ''; return x.toString(); };
    let homepageHtml = '';
    let homepageHeaders: Headers | null = null;
    let homepageTitle = '';

    const next = (): string | undefined => {
      while (queue.length) {
        const u = queue.shift()!;
        let n: string;
        try { n = norm(u); } catch { continue; }
        if (seen.has(n) || SKIP_EXT.test(n)) continue;
        const uo = new URL(n);
        if (uo.hostname.replace(/^www\./, '') !== base.hostname.replace(/^www\./, '')) continue;
        if (!allowed(uo.pathname, disallow)) continue;
        seen.add(n);
        return n;
      }
    };

    let active = 0;
    const worker = async () => {
      while (processed < limit && Date.now() - started < TIME_BUDGET_MS) {
        const url = next();
        if (!url) {
          if (active === 0) return;
          await new Promise((r) => setTimeout(r, 150)); // other workers may still add links
          continue;
        }
        if (processed >= limit) return;
        processed++;
        active++;
        try {
          const r = await safeFetch(url);
          if (r.status >= 400) {
            errors.push({ url, error: `HTTP ${r.status}` });
            await db.from('website_pages').upsert({
              website_id: site.id, workspace_id: site.workspace_id, url, path: new URL(url).pathname,
              status_code: r.status, title: `HTTP ${r.status}`, seo_score: 10,
              seo_issues: [{ issue: `Page returns HTTP ${r.status}`, severity: 'critical', explanation: 'Broken pages hurt crawl budget and user experience.', fix: 'Fix the page or 301-redirect it.' }],
              updated_at: new Date().toISOString(),
            }, { onConflict: 'website_id,url' });
            continue;
          }
          if (!/html|xml/i.test(r.contentType)) continue;
          if (!homepageHtml && new URL(url).pathname === '/') { homepageHtml = r.text; homepageHeaders = r.headers; }
          const page = extractPage(r.text, r.url, HINTS.get(url) ?? HINTS.get(r.url));
          if (!homepageTitle && page.path === '/') homepageTitle = page.title;
          const { internal_links, ...row } = page;
          await db.from('website_pages').upsert({
            ...row, website_id: site.id, workspace_id: site.workspace_id, status_code: r.status, updated_at: new Date().toISOString(),
          }, { onConflict: 'website_id,url' });
          // link discovery when no sitemap (or sitemap small)
          if (!onlyUrl && queue.length < limit) queue.push(...internal_links);
          await db.from('website_crawl_jobs').update({ pages_processed: processed, pages_discovered: seen.size + queue.length }).eq('id', jobId);
        } catch (e) {
          errors.push({ url, error: e instanceof Error ? e.message : String(e) });
        } finally {
          active--;
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));

    // Aggregate website stats
    const { data: agg } = await db.from('website_pages').select('seo_score,status_code').eq('website_id', site.id);
    const okPages = (agg || []).filter((p: { status_code: number }) => p.status_code < 400);
    const health = okPages.length ? Math.round(okPages.reduce((s: number, p: { seo_score: number }) => s + p.seo_score, 0) / okPages.length) : 0;
    const upd: Record<string, unknown> = {
      status: 'active', pages_count: (agg || []).length, health_score: health,
      last_crawled_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
    if (!onlyUrl) { upd.robots_txt_status = robotsStatus; upd.sitemap_url = sitemapUrl; }
    if (homepageHtml && homepageHeaders) upd.cms_type = detectCms(homepageHtml, homepageHeaders);
    if (homepageTitle) upd.title = homepageTitle;
    await db.from('websites').update(upd).eq('id', site.id);
    await db.from('website_crawl_jobs').update({
      status: 'completed', pages_processed: processed, errors, completed_at: new Date().toISOString(),
    }).eq('id', jobId);
    await logUsage(db, site.workspace_id, 'crawled_pages', processed);
  } catch (e) {
    await db.from('website_crawl_jobs').update({
      status: 'failed', errors: [...errors, { url: site.base_url, error: e instanceof Error ? e.message : String(e) }], completed_at: new Date().toISOString(),
    }).eq('id', jobId);
    await db.from('websites').update({ status: 'error' }).eq('id', site.id);
  }
}

Deno.serve(serveWithErrors(async (req) => {
  const body = await req.json();
  const { workspace_id, website_id, url, limit } = body as { workspace_id: string; website_id: string; url?: string; limit?: number };
  const ctx = await requireMember(req, workspace_id);
  const { data: site } = await ctx.db.from('websites').select('*').eq('id', website_id).eq('workspace_id', workspace_id).maybeSingle();
  if (!site) throw new HttpError(404, 'Website not found');
  await assertPublicUrl(site.base_url);
  if (url) {
    const u = await assertPublicUrl(url);
    if (u.hostname.replace(/^www\./, '') !== new URL(site.base_url).hostname.replace(/^www\./, '')) {
      throw new HttpError(400, 'URL must belong to the selected website domain');
    }
  }
  const { data: running } = await ctx.db.from('website_crawl_jobs').select('id,created_at').eq('website_id', website_id).in('status', ['pending', 'running']).order('created_at', { ascending: false }).limit(1);
  if (running?.length && Date.now() - new Date(running[0].created_at).getTime() < 5 * 60_000) {
    return json({ job_id: running[0].id, already_running: true });
  }
  const { data: job, error } = await ctx.db.from('website_crawl_jobs').insert({ workspace_id, website_id, status: 'pending' }).select('id').single();
  if (error) throw new HttpError(500, error.message);
  const cap = Math.min(Math.max(Number(limit) || 60, 1), HARD_MAX);
  const work = runCrawl(ctx.db, job.id, site, url ? 1 : cap, url);
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work); else await work;
  return json({ job_id: job.id });
}));
