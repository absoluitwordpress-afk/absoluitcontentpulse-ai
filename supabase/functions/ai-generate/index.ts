import { HttpError, json, serveWithErrors } from '../_shared/cors.ts';
import { logUsage, requireMember } from '../_shared/auth.ts';
import { claudeStructured } from '../_shared/anthropic.ts';

type DB = Awaited<ReturnType<typeof requireMember>>['db'];

async function buildContext(db: DB, workspaceId: string, websiteId?: string, focus?: string) {
  const { data: ws } = await db.from('workspaces').select('name,settings').eq('id', workspaceId).single();
  const brand = (ws?.settings as { brand?: Record<string, string> })?.brand || {};
  let pageQ = db.from('website_pages').select('url,title,page_type,word_count,seo_score,keywords,h1,headings,meta_description,content_text').eq('workspace_id', workspaceId).lt('status_code', 400);
  if (websiteId) pageQ = pageQ.eq('website_id', websiteId);
  const { data: pages } = await pageQ.order('word_count', { ascending: false }).limit(60);
  let kwQ = db.from('keyword_metrics').select('query,page_url,clicks,impressions,ctr,average_position').eq('workspace_id', workspaceId);
  if (websiteId) kwQ = kwQ.eq('website_id', websiteId);
  const { data: kws } = await kwQ.order('impressions', { ascending: false }).limit(60);
  let relevantPages = pages || [];
  if (focus) {
    const terms = focus.toLowerCase().split(/\W+/).filter((t) => t.length > 3);
    relevantPages = [...relevantPages].sort((a, b) => {
      const score = (p: { title: string; keywords: string[] }) => terms.filter((t) => `${p.title} ${(p.keywords || []).join(' ')}`.toLowerCase().includes(t)).length;
      return score(b) - score(a);
    });
  }
  return { ws, brand, pages: relevantPages, kws: kws || [] };
}

const brandBlock = (b: Record<string, string>, name?: string) =>
  [
    `Company: ${b.company || name || 'n/a'}`,
    b.offerings && `Offerings: ${b.offerings}`,
    b.audience && `Target audience: ${b.audience}`,
    b.voice && `Brand voice: ${b.voice}`,
    b.goals && `Business goals: ${b.goals}`,
  ].filter(Boolean).join('\n');

const SYSTEM = `You are a senior content strategist and SEO writer. Write original, accurate, genuinely useful content.
Rules: never invent statistics, customer names, quotes or case studies; if you lack a fact, write around it or phrase it as general guidance.
Ground every recommendation in the data supplied. Follow the brand voice when provided.`;

Deno.serve(serveWithErrors(async (req) => {
  const body = await req.json();
  const { action, workspace_id } = body;
  const ctx = await requireMember(req, workspace_id);
  const { db } = ctx;

  if (action === 'blog') {
    const { title, topic, audience, tone, primary_keyword, secondary_keywords = [], word_count = 1200, objective, website_id, idea_id } = body;
    if (!title || !primary_keyword) throw new HttpError(400, 'title and primary_keyword are required');
    const c = await buildContext(db, workspace_id, website_id, `${title} ${topic} ${primary_keyword}`);
    const related = c.pages.slice(0, 6).map((p) => `- ${p.title} (${p.url}) — ${p.word_count} words`).join('\n') || '(none crawled yet)';
    const queries = c.kws.filter((k) => `${k.query}`.toLowerCase().split(' ').some((w: string) => `${primary_keyword} ${topic}`.toLowerCase().includes(w) && w.length > 3)).slice(0, 10).map((k) => `- "${k.query}" (${k.impressions} impressions, pos ${Number(k.average_position).toFixed(1)})`).join('\n') || '(no Search Console data)';
    const target = Math.min(3500, Math.max(400, Number(word_count)));
    const { result, tokens } = await claudeStructured<{
      title: string; meta_title: string; meta_description: string; body_markdown: string; keywords: string[]; faq: { question: string; answer: string }[];
    }>({
      system: SYSTEM,
      user: `Write a complete blog article.\n\nWorking title: ${title}\nTopic: ${topic || title}\nPrimary keyword: ${primary_keyword}\nSecondary keywords: ${secondary_keywords.join(', ') || 'none'}\nAudience: ${audience || 'general business readers'}\nTone: ${tone || 'authoritative and practical'}\nBusiness objective: ${objective || 'build authority and generate inquiries'}\nTarget length: about ${target} words.\n\nBRAND CONTEXT\n${brandBlock(c.brand, c.ws?.name)}\n\nEXISTING SITE PAGES (link to relevant ones naturally using their URLs, don't duplicate them)\n${related}\n\nREAL SEARCH QUERIES RELATED TO THIS TOPIC\n${queries}\n\nRequirements: markdown with a single H1, an introduction, H2/H3 structure, concrete steps/examples, a conclusion with a clear next step; meta_title ≤ 60 chars; meta_description 120–155 chars; 3–5 FAQs answering real search intent.`,
      tool: {
        name: 'submit_article',
        description: 'Return the finished article',
        input_schema: {
          type: 'object',
          properties: {
            title: { type: 'string' }, meta_title: { type: 'string' }, meta_description: { type: 'string' },
            body_markdown: { type: 'string' }, keywords: { type: 'array', items: { type: 'string' } },
            faq: { type: 'array', items: { type: 'object', properties: { question: { type: 'string' }, answer: { type: 'string' } }, required: ['question', 'answer'] } },
          },
          required: ['title', 'meta_title', 'meta_description', 'body_markdown', 'keywords', 'faq'],
        },
      },
      maxTokens: Math.min(16000, Math.round(target * 2.2) + 2000),
    });
    const { data: row, error } = await db.from('generated_content').insert({
      workspace_id, idea_id: idea_id || null, platform: 'blog', title: result.title, body: result.body_markdown,
      meta_title: result.meta_title, meta_description: result.meta_description, keywords: result.keywords, faq: result.faq,
      tone, target_audience: audience, word_count: result.body_markdown.split(/\s+/).length, status: 'draft',
    }).select('*').single();
    if (error) throw new HttpError(500, error.message);
    await logUsage(db, workspace_id, 'ai_tokens', tokens);
    if (idea_id) await db.from('content_ideas').update({ status: 'in_progress' }).eq('id', idea_id).eq('workspace_id', workspace_id);
    return json({ content: row });
  }

  if (action === 'social') {
    const { platform, topic, tone, website_id } = body;
    if (!['linkedin', 'facebook', 'instagram'].includes(platform)) throw new HttpError(400, 'Invalid platform');
    if (!topic) throw new HttpError(400, 'topic is required');
    const c = await buildContext(db, workspace_id, website_id, topic);
    const guide = {
      linkedin: 'LinkedIn: strong first line hook, short paragraphs, a concrete insight or framework, a question to close, 3–5 relevant hashtags. 120–250 words.',
      facebook: 'Facebook: conversational, community-friendly, 60–120 words, one clear call to action, up to 3 hashtags.',
      instagram: 'Instagram: punchy caption with a hook; if educational, structure as carousel slide texts (Slide 1..N) followed by caption; 8–12 relevant hashtags.',
    }[platform as 'linkedin' | 'facebook' | 'instagram'];
    const { result, tokens } = await claudeStructured<{ post: string; hashtags: string[] }>({
      system: SYSTEM,
      user: `Create a ${platform} post.\nTopic: ${topic}\nTone: ${tone || 'tactical and actionable'}\n${guide}\n\nBRAND CONTEXT\n${brandBlock(c.brand, c.ws?.name)}\n\nSite pages for reference:\n${c.pages.slice(0, 5).map((p) => `- ${p.title} (${p.url})`).join('\n') || '(none)'}\n\nDo not include made-up statistics. Put hashtags in the hashtags array, not in post.`,
      tool: {
        name: 'submit_post', description: 'Return the social post',
        input_schema: { type: 'object', properties: { post: { type: 'string' }, hashtags: { type: 'array', items: { type: 'string' } } }, required: ['post', 'hashtags'] },
      },
      maxTokens: 1500,
    });
    const text = `${result.post.trim()}\n\n${result.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' ')}`;
    const { data: row, error } = await db.from('generated_content').insert({
      workspace_id, platform, title: topic.slice(0, 120), body: text, tone, word_count: text.split(/\s+/).length, status: 'draft', keywords: result.hashtags,
    }).select('*').single();
    if (error) throw new HttpError(500, error.message);
    await logUsage(db, workspace_id, 'ai_tokens', tokens);
    return json({ content: row });
  }

  if (action === 'ideas') {
    const { website_id } = body;
    const c = await buildContext(db, workspace_id, website_id);
    if (!c.pages.length && !c.kws.length) throw new HttpError(400, 'No data yet. Crawl your website (Website Analyzer) or connect Search Console first, so recommendations are based on real evidence.');
    const { data: items } = await db.from('content_items').select('title,platform,overall_score,url').eq('workspace_id', workspace_id).limit(30);
    const striking = c.kws.filter((k) => k.average_position >= 8 && k.average_position <= 20 && k.impressions >= 50);
    const dataset = {
      pages: c.pages.slice(0, 40).map((p) => ({ url: p.url, title: p.title, type: p.page_type, words: p.word_count, seo_score: p.seo_score, keywords: (p.keywords || []).slice(0, 5) })),
      search_queries: c.kws.slice(0, 40).map((k) => ({ query: k.query, page: k.page_url, clicks: k.clicks, impressions: k.impressions, ctr: Number(k.ctr), position: Number(k.average_position) })),
      striking_distance: striking.slice(0, 15).map((k) => ({ query: k.query, impressions: k.impressions, position: Number(k.average_position) })),
      existing_content: items || [],
    };
    const { result, tokens } = await claudeStructured<{ ideas: Array<Record<string, unknown>> }>({
      system: SYSTEM + '\nYou produce content recommendations. In supporting evidence only cite numbers that appear verbatim in the DATA. If search data is absent, base reasoning on the crawl (content gaps, thin pages, missing topics) and say so; use confidence below 0.7 in that case.',
      user: `BRAND CONTEXT\n${brandBlock(c.brand, c.ws?.name)}\n\nDATA (JSON)\n${JSON.stringify(dataset)}\n\nProduce 6 prioritized content recommendations (mix of blog, linkedin, facebook, instagram where it makes sense). Avoid topics already covered by existing pages unless proposing a refresh/expansion. Each needs a concrete title, topic, keywords, audience, objective, and a reasoning paragraph citing the specific evidence.`,
      tool: {
        name: 'submit_ideas', description: 'Return recommendations',
        input_schema: {
          type: 'object',
          properties: {
            ideas: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' }, topic: { type: 'string' }, platform: { type: 'string', enum: ['blog', 'linkedin', 'facebook', 'instagram'] },
                  content_type: { type: 'string' }, suggested_keywords: { type: 'array', items: { type: 'string' } }, target_audience: { type: 'string' },
                  reasoning: { type: 'string' }, expected_objective: { type: 'string' }, priority: { type: 'string', enum: ['low', 'medium', 'high'] },
                  confidence_score: { type: 'number' },
                  evidence: { type: 'object', properties: { reference_page: { type: 'string' }, impressions: { type: 'number' }, position: { type: 'number' }, ctr: { type: 'number' }, note: { type: 'string' } } },
                },
                required: ['title', 'topic', 'platform', 'content_type', 'suggested_keywords', 'target_audience', 'reasoning', 'expected_objective', 'priority', 'confidence_score'],
              },
            },
          },
          required: ['ideas'],
        },
      },
      maxTokens: 5000,
    });
    const rows = (result.ideas || []).slice(0, 8).map((i) => ({
      workspace_id, title: i.title, topic: i.topic, platform: i.platform, content_type: i.content_type,
      suggested_keywords: i.suggested_keywords, target_audience: i.target_audience, reasoning: i.reasoning,
      supporting_metrics: i.evidence || {}, expected_objective: i.expected_objective, priority: i.priority,
      confidence_score: Math.max(0, Math.min(0.99, Number(i.confidence_score) || 0.6)), status: 'pending',
    }));
    const { data: inserted, error } = await db.from('content_ideas').insert(rows).select('*');
    if (error) throw new HttpError(500, error.message);
    await logUsage(db, workspace_id, 'ai_tokens', tokens);
    return json({ ideas: inserted });
  }

  throw new HttpError(400, 'Unknown action');
}));
