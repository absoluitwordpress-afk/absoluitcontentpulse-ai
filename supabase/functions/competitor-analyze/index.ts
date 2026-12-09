import { HttpError, json, serveWithErrors } from '../_shared/cors.ts';
import { logUsage, requireMember } from '../_shared/auth.ts';
import { claudeStructured } from '../_shared/anthropic.ts';
import { assertPublicUrl, safeFetch } from '../_shared/ssrf.ts';
import { extractPage, topKeywords } from '../_shared/seo.ts';

async function sitemapUrls(origin: string): Promise<{ loc: string; lastmod?: string }[]> {
  const out: { loc: string; lastmod?: string }[] = [];
  const visit = async (url: string, depth: number) => {
    if (depth > 2 || out.length > 3000) return;
    try {
      const r = await safeFetch(url, { maxBytes: 5_000_000 });
      if (r.status !== 200) return;
      if (/<sitemapindex/i.test(r.text)) {
        const kids = [...r.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
        for (const k of kids.slice(0, 10)) await visit(k, depth + 1);
      } else {
        for (const m of r.text.matchAll(/<url>([\s\S]*?)<\/url>/gi)) {
          const loc = m[1].match(/<loc>\s*([^<\s]+)\s*<\/loc>/i)?.[1];
          const lastmod = m[1].match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/i)?.[1];
          if (loc) out.push({ loc: loc.replace(/&amp;/g, '&'), lastmod });
        }
      }
    } catch { /* ignore */ }
  };
  let robots = '';
  try { const r = await safeFetch(`${origin}/robots.txt`); if (r.status === 200) robots = r.text; } catch { /* ignore */ }
  const fromRobots = [...robots.matchAll(/^sitemap:\s*(\S+)/gim)].map((m) => m[1]);
  for (const c of [...new Set([...fromRobots, `${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`, `${origin}/wp-sitemap.xml`])]) {
    await visit(c, 0);
    if (out.length) break;
  }
  return out;
}

Deno.serve(serveWithErrors(async (req) => {
  const { workspace_id, url, competitor_id } = await req.json();
  const ctx = await requireMember(req, workspace_id);
  let target = url as string | undefined;
  if (competitor_id) {
    const { data } = await ctx.db.from('competitor_websites').select('base_url').eq('id', competitor_id).eq('workspace_id', workspace_id).maybeSingle();
    target = data?.base_url;
  }
  if (!target) throw new HttpError(400, 'url is required');
  if (!/^https?:\/\//i.test(target)) target = `https://${target}`;
  const base = await assertPublicUrl(target);
  const origin = base.origin;
  const domain = base.hostname.replace(/^www\./, '');

  const home = await safeFetch(origin);
  if (home.status >= 400) throw new HttpError(400, `Could not load ${origin} (HTTP ${home.status})`);
  const homePage = extractPage(home.text, home.url);

  const urls = await sitemapUrls(origin);
  const blogUrls = urls.filter((u) => /\/(blog|articles?|news|insights|posts?|resources)\//i.test(u.loc) || /\/\d{4}\/\d{2}\//.test(u.loc));
  const dated = blogUrls.map((u) => u.lastmod).filter(Boolean).map((d) => new Date(d!).getTime()).filter((t) => !isNaN(t)).sort((a, b) => b - a);
  const last90 = dated.filter((t) => t > Date.now() - 90 * 86400000).length;
  const perMonth = last90 / 3;
  const frequency = !dated.length ? 'unknown' : perMonth >= 12 ? 'daily-ish (12+/mo)' : perMonth >= 4 ? 'weekly' : perMonth >= 1 ? 'monthly' : 'rarely';

  // Sample up to 12 recent public articles for real topic data
  const sample = (blogUrls.length ? [...blogUrls].sort((a, b) => (b.lastmod || '').localeCompare(a.lastmod || '')) : urls).slice(0, 12);
  const titles: { url: string; title: string; h2: string[]; words: number }[] = [];
  for (const s of sample) {
    try {
      const r = await safeFetch(s.loc, { timeoutMs: 8000 });
      if (r.status === 200 && /html/i.test(r.contentType)) {
        const p = extractPage(r.text, r.url);
        titles.push({ url: s.loc, title: p.title, h2: p.headings.h2.slice(0, 6), words: p.word_count });
      }
    } catch { /* skip */ }
  }
  const topics = topKeywords(titles.map((t) => `${t.title} ${t.h2.join(' ')}`).join(' . '), 8);

  // our own coverage for gap analysis
  const { data: ours } = await ctx.db.from('website_pages').select('title,keywords').eq('workspace_id', workspace_id).limit(80);
  let gaps: { topic: string; why: string }[] = [];
  let tokens = 0;
  if (titles.length) {
    const ai = await claudeStructured<{ gaps: { topic: string; why: string }[] }>({
      system: 'You are a content strategist. Compare a competitor’s real public articles with our existing pages and identify content gaps. Only use the data given.',
      user: `COMPETITOR (${domain}) SAMPLED ARTICLES:\n${JSON.stringify(titles)}\n\nOUR EXISTING PAGES:\n${JSON.stringify((ours || []).map((o) => o.title))}\n\nList up to 6 topics the competitor covers that we do not, each with a one-sentence reason it is worth covering.`,
      tool: { name: 'submit_gaps', description: 'Content gaps', input_schema: { type: 'object', properties: { gaps: { type: 'array', items: { type: 'object', properties: { topic: { type: 'string' }, why: { type: 'string' } }, required: ['topic', 'why'] } } }, required: ['gaps'] } },
      maxTokens: 1500,
    }).catch(() => null);
    if (ai) { gaps = ai.result.gaps; tokens = ai.tokens; }
  }

  const row = {
    workspace_id, domain, base_url: origin, name: homePage.title.split(/[|–-]/)[0].trim() || domain,
    estimated_monthly_traffic: 0, top_topics: topics, publishing_frequency: frequency, public_blogs_count: blogUrls.length,
    content_gaps: gaps, last_analyzed_at: new Date().toISOString(),
  };
  const { data: saved, error } = await ctx.db.from('competitor_websites').upsert(row, { onConflict: 'workspace_id,domain' }).select('*').single();
  if (error) throw new HttpError(500, error.message);
  if (tokens) await logUsage(ctx.db, workspace_id, 'ai_tokens', tokens);
  return json({ competitor: saved, sampled_articles: titles });
}));
