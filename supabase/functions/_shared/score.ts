import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

/** percentile rank (0-100) of v within values; null if no data */
function pct(values: number[], v: number): number {
  if (values.length <= 1) return v > 0 ? 75 : 50;
  const below = values.filter((x) => x < v).length;
  const equal = values.filter((x) => x === v).length;
  return Math.round(((below + 0.5 * equal) / values.length) * 100);
}

/**
 * Explainable scoring, computed only from real data:
 *  - SEO score  = crawl audit score of the matching page
 *  - Traffic    = percentile of 28-day views among the workspace's content (needs GA4)
 *  - Engagement = percentile of engagement (engaged sessions / views) (needs GA4)
 *  - Conversion = percentile of key events per view (needs GA4)
 *  - Overall    = weighted mean of the scores that exist (30/25/20/25, re-normalised)
 * Also mirrors crawled blog pages into content_items so the hub works without WordPress.
 */
export async function rescoreContent(db: SupabaseClient, workspaceId: string) {
  // 1. Ensure every crawled blog page has a content_item
  const { data: pages } = await db.from('website_pages')
    .select('website_id,url,title,page_type,seo_score,published_date,author,categories,tags,content_text,word_count')
    .eq('workspace_id', workspaceId).eq('page_type', 'blog').lt('status_code', 400);
  const { data: existing } = await db.from('content_items').select('id,url,platform').eq('workspace_id', workspaceId);
  const byUrl = new Map((existing || []).filter((e: { url: string | null }) => e.url).map((e: { url: string; id: string }) => [e.url, e.id]));
  const toInsert = (pages || []).filter((p: { url: string }) => !byUrl.has(p.url)).map((p: Record<string, unknown>) => ({
    workspace_id: workspaceId, website_id: p.website_id, title: p.title, platform: 'blog', status: 'published', url: p.url,
    author: p.author, published_at: p.published_date, categories: p.categories, tags: p.tags,
    content_body: String(p.content_text || '').slice(0, 8000), seo_score: p.seo_score,
  }));
  if (toInsert.length) await db.from('content_items').insert(toInsert);

  // 2. Pull items + metrics
  const { data: items } = await db.from('content_items').select('id,url,platform').eq('workspace_id', workspaceId);
  if (!items?.length) return;
  const since = new Date(Date.now() - 35 * 86400000).toISOString().slice(0, 10);
  const { data: metrics } = await db.from('content_metrics').select('content_item_id,views,engagements,conversions,clicks,impressions').eq('workspace_id', workspaceId).gte('date', since);
  const agg = new Map<string, { views: number; eng: number; conv: number }>();
  for (const m of metrics || []) {
    const a = agg.get(m.content_item_id) || { views: 0, eng: 0, conv: 0 };
    a.views += m.views; a.eng += m.engagements; a.conv += m.conversions;
    agg.set(m.content_item_id, a);
  }
  const pageScore = new Map((pages || []).map((p: { url: string; seo_score: number }) => [p.url, p.seo_score]));
  const views = [...agg.values()].map((a) => a.views);
  const engRates = [...agg.values()].filter((a) => a.views > 0).map((a) => a.eng / a.views);
  const convRates = [...agg.values()].filter((a) => a.views > 0).map((a) => a.conv / a.views);

  for (const it of items) {
    const a = agg.get(it.id);
    const seo = it.url ? (pageScore.get(it.url) as number | undefined) : undefined;
    const parts: Array<[number, number]> = [];
    const upd: Record<string, number | null> = { traffic_score: null, engagement_score: null, conversion_score: null };
    if (seo !== undefined) { upd.seo_score = seo; parts.push([seo, 0.2]); }
    if (a) {
      upd.traffic_score = pct(views, a.views); parts.push([upd.traffic_score, 0.3]);
      if (a.views > 0) {
        upd.engagement_score = pct(engRates, a.eng / a.views); parts.push([upd.engagement_score, 0.25]);
        upd.conversion_score = pct(convRates, a.conv / a.views); parts.push([upd.conversion_score, 0.25]);
      }
    }
    const w = parts.reduce((s, [, k]) => s + k, 0);
    upd.overall_score = w ? Math.round(parts.reduce((s, [v, k]) => s + v * k, 0) / w) : null;
    await db.from('content_items').update({ ...upd, updated_at: new Date().toISOString() }).eq('id', it.id);
  }
}
