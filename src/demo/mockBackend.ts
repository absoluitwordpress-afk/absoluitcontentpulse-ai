/* eslint-disable @typescript-eslint/no-explicit-any */
// DEMO ONLY: in-browser stand-in for Supabase + Edge Functions, used by the hosted demo build (VITE_DEMO=true).
// The production build never imports this file.
export const DEMO_ORIGIN = 'https://demo.contentpulse.local';

const uid = () => crypto.randomUUID();
const day = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const iso = (n: number) => new Date(Date.now() - n * 86400000).toISOString();
const WS = '22222222-2222-2222-2222-222222222222';
const SITE = '33333333-3333-3333-3333-333333333333';
const USER = { id: '11111111-1111-1111-1111-111111111111', email: 'demo@absoluit.com', user_metadata: { full_name: 'Demo User' }, aud: 'authenticated', app_metadata: {}, created_at: iso(30) };

const page = (i: number, path: string, type: string, title: string, words: number, score: number, issues: any[], h2: string[] = []) => ({
  id: `p${i}`, website_id: SITE, url: `https://absoluit.com${path}`, path, page_type: type, title, meta_description: issues.some((x) => x.issue.includes('meta')) ? null : `${title} — Absoluit`, h1: issues.some((x) => x.issue.includes('H1')) ? null : title,
  headings: { h2, h3: [] }, content_text: '', word_count: words, reading_time_minutes: Math.ceil(words / 200), author: null, published_date: null, keywords: ['ai solutions', 'data engineering'].slice(0, 2), internal_links_count: 6 + i, external_links_count: 1,
  images: [{ url: '/a.png', alt: '' }], status_code: 200, seo_score: score, seo_issues: issues,
});
const crit = (issue: string) => ({ issue, severity: 'critical', explanation: 'Search engines rely on this to understand and rank the page.', fix: 'Add it, keeping it unique and descriptive.' });
const warn = (issue: string) => ({ issue, severity: 'warning', explanation: 'Affects accessibility and rankings.', fix: 'Review and improve.' });

const db: Record<string, any[]> = {
  workspaces: [{ id: WS, name: 'Demo Workspace', slug: 'demo', type: 'business', created_at: iso(30), settings: { lead_webhook_key: 'demo0000000000000000000000000000', default_currency: 'USD', brand: { company: 'Absoluit', audience: 'CTOs and marketing directors at mid-size companies', voice: 'Confident, practical, no jargon', goals: 'Book discovery calls', offerings: 'AI solutions, data engineering, marketing intelligence' } } }],
  workspace_members: [{ role: 'owner' }],
  websites: [{ id: SITE, workspace_id: WS, domain: 'absoluit.com', base_url: 'https://absoluit.com', title: 'Absoluit | AI-Powered Digital Solutions', cms_type: 'wordpress', status: 'active', sitemap_url: 'https://absoluit.com/sitemap.xml', robots_txt_status: 'Found (all allowed)', pages_count: 7, health_score: 79, last_crawled_at: iso(0) }],
  website_pages: [
    page(1, '/', 'landing_page', 'Absoluit — AI-powered digital solutions', 640, 91, [warn('Images missing alt text')], ['Services', 'Case studies', 'Contact']),
    page(2, '/services/ai-solutions', 'service', 'AI Solutions for Enterprise', 520, 86, [warn('Images missing alt text')], ['LLM orchestration', 'Production infrastructure']),
    page(3, '/services/data-engineering', 'service', 'Data Engineering Services', 410, 74, [crit('Missing meta description')], ['Pipelines']),
    page(4, '/blog/serverless-data-pipelines', 'blog', 'Building Serverless Data Pipelines on Google Cloud', 1890, 94, [], ['Ingestion patterns', 'Dataproc Serverless vs GCE', 'Cost optimization']),
    page(5, '/blog/ai-marketing-intelligence', 'blog', 'Why AI Marketing Intelligence Beats Dashboards', 1420, 90, [warn('Meta description length not optimal')], ['Reactive reporting', 'Closing the loop']),
    page(6, '/blog/seo-migration-mistakes', 'blog', 'SEO migration mistakes', 180, 48, [crit('Missing H1'), crit('Missing meta description'), { ...warn('Thin article content'), explanation: 'Only 180 words for a blog article.', fix: 'Expand to 800+ words.' }]),
    page(7, '/old-page', 'page', 'HTTP 404', 0, 10, [crit('Page returns HTTP 404')]),
  ].map((p, i) => (i === 6 ? { ...p, status_code: 404 } : p)),
  website_crawl_jobs: [{ id: 'j1', website_id: SITE, status: 'completed', pages_discovered: 7, pages_processed: 7, errors: [{ url: 'https://absoluit.com/old-page', error: 'HTTP 404' }], created_at: iso(0) }],
  traffic_metrics: Array.from({ length: 90 }, (_, i) => { const t = 89 - i; return { date: day(t), users: 160 + Math.round(i * 1.6 + 25 * Math.sin(i / 3)), new_users: 90, sessions: 210 + Math.round(i * 2.1 + 30 * Math.sin(i / 3)), views: 480 + Math.round(i * 4 + 50 * Math.sin(i / 3)) }; }),
  search_daily: Array.from({ length: 90 }, (_, i) => ({ date: day(89 - i), clicks: 18 + Math.round(i * 0.25 + 6 * Math.sin(i / 2)), impressions: 520 + i * 9 })),
  keyword_metrics: [
    ['serverless data pipeline gcp', 'blog/serverless-data-pipelines', 38, 2100, 11.4, 'page_one_striking_distance'],
    ['dataproc serverless vs gce', 'blog/serverless-data-pipelines', 22, 1480, 9.8, 'page_one_striking_distance'],
    ['enterprise ai saas', 'services/ai-solutions', 9, 1250, 14.2, 'page_one_striking_distance'],
    ['ai marketing intelligence', 'blog/ai-marketing-intelligence', 15, 980, 6.1, 'high_impression_low_ctr'],
    ['marketing analytics ai', '', 5, 760, 7.9, 'high_impression_low_ctr'],
    ['seo audit after migration', 'blog/seo-migration-mistakes', 3, 540, 16.3, 'page_one_striking_distance'],
    ['absoluit', '', 120, 400, 1.2, 'none'],
  ].map((k, i) => ({ id: `k${i}`, query: k[0], page_url: `https://absoluit.com/${k[1]}`, clicks: k[2], impressions: k[3], ctr: (k[2] as number) / (k[3] as number), average_position: k[4], opportunity_type: k[5] })),
  content_items: [
    ['Building Serverless Data Pipelines on Google Cloud', '/blog/serverless-data-pipelines', 88, 92, 81, 94, 74], ['Why AI Marketing Intelligence Beats Dashboards', '/blog/ai-marketing-intelligence', 76, 70, 79, 90, 66], ['SEO migration mistakes', '/blog/seo-migration-mistakes', 31, null, null, 48, null],
  ].map((c, i) => ({ id: `c${i}`, title: c[0], platform: 'blog', status: 'published', url: `https://absoluit.com${c[1]}`, published_at: iso(20 + i), overall_score: c[2], traffic_score: c[3], engagement_score: c[4], seo_score: c[5], conversion_score: c[6] })),
  content_metrics: [{ content_item_id: 'c0', views: 2140, conversions: 9 }, { content_item_id: 'c1', views: 1210, conversions: 3 }],
  content_ideas: [], generated_content: [], integrations: [], reports: [],
  competitor_websites: [], content_calendar: [
    { id: 'cal1', generated_content_id: null, title: 'Serverless vs dedicated clusters', platform: 'blog', scheduled_date: day(-4), scheduled_time: '09:00:00', status: 'scheduled', notes: null },
    { id: 'cal2', generated_content_id: null, title: 'LinkedIn: 3 SEO migration mistakes', platform: 'linkedin', scheduled_date: day(-6), scheduled_time: '10:00:00', status: 'scheduled', notes: null },
  ],
  conversions: [
    ['Priya Nair', 'priya@northwind.io', 'Northwind', '/blog/serverless-data-pipelines', 'organic', 'qualified', 4800, 3], ['Tom Becker', 'tom@fintechglobal.com', 'FinTech Global', '/services/ai-solutions', 'linkedin', 'customer', 12000, 9], ['Aisha Khan', 'aisha@retailco.com', 'RetailCo', '/blog/ai-marketing-intelligence', 'organic', 'lead', 2500, 12],
  ].map((l, i) => ({ id: `l${i}`, content_item_id: null, lead_name: l[0], lead_email: l[1], lead_company: l[2], page_url: `https://absoluit.com${l[3]}`, source: l[4], campaign_name: null, status: l[5], value: l[6], converted_at: iso(l[7] as number) })),
};

const R = (status: number, body: unknown, extra: Record<string, string> = {}) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...extra } });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const CANNED_ERR = 'Demo mode: this needs real credentials. It works in the deployed version once you add your keys.';

async function fn(name: string, b: any): Promise<Response> {
  await wait(900);
  if (name === 'ai-generate') {
    if (b.action === 'ideas') {
      const rows = [
        { title: 'Dataproc Serverless vs GCE: a cost and latency benchmark', topic: 'Data engineering', platform: 'blog', content_type: 'Comparison guide', suggested_keywords: ['dataproc serverless vs gce', 'serverless data pipeline gcp'], target_audience: 'Data engineers and architects', reasoning: 'Your query “dataproc serverless vs gce” has 1,480 impressions at average position 9.8 but only 22 clicks. Your existing article covers it briefly (3 sections); a dedicated benchmark page should push it onto page one.', supporting_metrics: { impressions: 1480, position: 9.8, reference_page: '/blog/serverless-data-pipelines' }, expected_objective: 'Capture high-intent infrastructure buyers', confidence_score: 0.86, priority: 'high' },
        { title: 'Refresh “SEO migration mistakes” into a full 1,500-word guide', topic: 'SEO', platform: 'blog', content_type: 'Content refresh', suggested_keywords: ['seo audit after migration'], target_audience: 'Technical founders', reasoning: 'The crawl found this page has only 180 words, no H1 and no meta description (SEO score 48), yet the query “seo audit after migration” shows 540 impressions at position 16.3.', supporting_metrics: { impressions: 540, position: 16.3, reference_page: '/blog/seo-migration-mistakes' }, expected_objective: 'Win page-one rankings with an existing URL', confidence_score: 0.9, priority: 'high' },
        { title: '3 SEO migration mistakes that cost B2B sites traffic', topic: 'SEO', platform: 'linkedin', content_type: 'Thought-leadership post', suggested_keywords: ['technical seo', 'site migration'], target_audience: 'Growth marketers', reasoning: 'Promotes the refreshed migration guide to your LinkedIn audience once it is published.', supporting_metrics: { note: 'Companion to the refresh above' }, expected_objective: 'Drive traffic to the refreshed guide', confidence_score: 0.64, priority: 'medium' },
      ].map((r) => ({ ...r, id: uid(), status: 'pending', created_at: new Date().toISOString() }));
      db.content_ideas.unshift(...rows); return R(200, { ideas: rows });
    }
    const platform = b.action === 'blog' ? 'blog' : b.platform;
    const title = b.title || String(b.topic || '').slice(0, 80);
    const body = b.action === 'blog'
      ? `# ${title}\n\n> DEMO TEXT: in the live app Claude writes the full ${b.word_count || 1200}-word article from your crawl, search data and brand profile.\n\n## Introduction\nThis sample shows the structure the real generator produces for “${b.primary_keyword}”: an introduction aimed at ${b.audience || 'your audience'}, clear H2/H3 sections, concrete steps and a closing call to action.\n\n## Why it matters\nReal output cites your own pages for internal links and targets queries from your Search Console data.\n\n## Next step\nConnect your accounts to generate the real thing.`
      : `DEMO POST: in the live app Claude writes a native ${platform} post in your brand voice about:\n\n${b.topic}\n\n#demo #contentpulse`;
    const row = { id: uid(), idea_id: b.idea_id || null, platform, title, body, meta_title: `${title}`.slice(0, 60), meta_description: 'Demo meta description generated for the sample article.', keywords: [b.primary_keyword || 'demo'], faq: b.action === 'blog' ? [{ question: `What is ${b.primary_keyword}?`, answer: 'Demo answer. The live app writes real FAQs for search intent.' }] : [], status: 'draft', tone: b.tone, target_audience: b.audience, word_count: body.split(/\s+/).length, created_at: new Date().toISOString() };
    db.generated_content.unshift(row); return R(200, { content: row });
  }
  if (name === 'crawl-website') { const j = db.website_crawl_jobs[0]; j.created_at = new Date().toISOString(); return R(200, { job_id: j.id }); }
  if (name === 'competitor-analyze') {
    const d = String(b.url || 'competitor.com').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    const row = { id: uid(), domain: d, base_url: `https://${d}`, name: d, top_topics: ['data platform', 'cloud migration', 'ai governance'], publishing_frequency: 'weekly', public_blogs_count: 64, content_gaps: [{ topic: 'AI governance checklist', why: 'They cover it in 4 articles; you have none.' }, { topic: 'Cloud cost optimization', why: 'Their most recently updated cluster of posts.' }], last_analyzed_at: new Date().toISOString() };
    db.competitor_websites.unshift(row); return R(200, { competitor: row });
  }
  return R(400, { error: CANNED_ERR });
}

export function installDemoBackend() {
  const real = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : null;
    const url = new URL(req ? req.url : String(input));
    if (url.origin !== DEMO_ORIGIN) return real(input as any, init);
    const method = (init?.method || req?.method || 'GET').toUpperCase();
    const headers = new Headers(init?.headers || req?.headers);
    const raw = init?.body ?? (req ? await req.text() : undefined);
    let body: any = {}; try { body = raw ? JSON.parse(raw as string) : {}; } catch { /* ignore */ }
    const p = url.pathname;

    if (p.startsWith('/auth/v1/token')) return R(200, { access_token: `${btoa('{"alg":"HS256"}')}.${btoa(JSON.stringify({ sub: USER.id, exp: 4102444800, role: 'authenticated' })).replace(/=/g, '')}.sig`, token_type: 'bearer', expires_in: 3600, refresh_token: 'r', user: USER });
    if (p.startsWith('/auth/v1/user')) return R(200, USER);
    if (p.startsWith('/auth/v1/logout')) return R(204, undefined);
    if (p.startsWith('/functions/v1/')) return fn(p.split('/').pop()!, body);
    if (p.startsWith('/rest/v1/rpc/')) {
      const r = p.split('/').pop();
      if (r === 'workspace_member_list') return R(200, [{ user_id: USER.id, email: USER.email, full_name: 'Demo User', role: 'owner', joined_at: iso(30) }]);
      return R(400, { message: CANNED_ERR });
    }
    if (p.startsWith('/rest/v1/')) {
      const table = p.split('/').pop()!; const rows = (db[table] ||= []);
      const single = (headers.get('accept') || '').includes('pgrst.object');
      const want = (headers.get('prefer') || '').includes('return=representation');
      const idF = url.searchParams.get('id')?.replace('eq.', '');
      const sel = idF ? rows.filter((r) => r.id === idF) : rows;
      const out = (data: any[]) => (single ? (data[0] ? R(200, data[0]) : R(406, { code: 'PGRST116', message: '0 rows' })) : R(200, data, { 'Content-Range': `0-${Math.max(0, data.length - 1)}/${data.length}` }));
      if (method === 'HEAD') return new Response(null, { status: 200, headers: { 'Content-Range': `*/${sel.length}` } });
      if (method === 'GET') return out(sel);
      if (method === 'POST') { const items = (Array.isArray(body) ? body : [body]).map((x) => ({ id: uid(), created_at: new Date().toISOString(), ...x })); rows.unshift(...items); return want ? (single ? R(201, items[0]) : R(201, items)) : R(201, undefined); }
      if (method === 'PATCH') { sel.forEach((r) => Object.assign(r, body)); return want ? out(sel) : R(204, undefined); }
      if (method === 'DELETE') { db[table] = rows.filter((r) => !sel.includes(r)); return R(204, undefined); }
    }
    return R(404, {});
  };
}
