// deno-lint-ignore-file no-explicit-any
import { parseHTML } from 'npm:linkedom@0.18';

// linkedom's DOM is not typed against the lib.dom globals in Deno; treat nodes loosely.
// deno-lint-ignore no-explicit-any
type Element = any;

export interface SeoIssue {
  issue: string;
  severity: 'critical' | 'warning' | 'info';
  explanation: string;
  fix: string;
}

export interface ExtractedPage {
  url: string;
  path: string;
  canonical_url: string;
  page_type: 'blog' | 'landing_page' | 'service' | 'product' | 'category' | 'page';
  title: string;
  meta_description: string;
  h1: string;
  headings: { h2: string[]; h3: string[] };
  content_text: string;
  word_count: number;
  reading_time_minutes: number;
  author: string | null;
  published_date: string | null;
  modified_date: string | null;
  categories: string[];
  tags: string[];
  keywords: string[];
  internal_links_count: number;
  external_links_count: number;
  internal_links: string[];
  images: { url: string; alt: string }[];
  seo_score: number;
  seo_issues: SeoIssue[];
}

const STOP = new Set(
  'the a an and or but if then else for of to in on at by with from as is are was were be been being this that these those it its you your we our they their i he she his her them not no yes can will would should could may might have has had do does did so than too very just also more most such into over under about after before between through during up down out off again further once here there when where why how all any both each few other some own same only s t'.split(
    ' ',
  ),
);

export function topKeywords(text: string, n = 8): string[] {
  const words = text.toLowerCase().replace(/[^\p{L}\p{N}\s'-]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w) && !/^\d+$/.test(w));
  const uni = new Map<string, number>();
  const bi = new Map<string, number>();
  for (let i = 0; i < words.length; i++) {
    uni.set(words[i], (uni.get(words[i]) || 0) + 1);
    if (i < words.length - 1) {
      const b = `${words[i]} ${words[i + 1]}`;
      bi.set(b, (bi.get(b) || 0) + 1);
    }
  }
  const bigrams = [...bi.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, Math.ceil(n / 2)).map(([w]) => w);
  const unigrams = [...uni.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).map(([w]) => w);
  const out: string[] = [...bigrams];
  for (const u of unigrams) {
    if (out.length >= n) break;
    if (!out.some((b) => b.includes(u))) out.push(u);
  }
  return out.slice(0, n);
}

function detectType(url: URL, ogType: string, hasArticleSchema: boolean): ExtractedPage['page_type'] {
  const p = url.pathname.toLowerCase();
  if (p === '/' || p === '') return 'landing_page';
  if (hasArticleSchema || ogType === 'article' || /\/(blog|articles?|news|insights|posts?|resources)\//.test(p) || /\/\d{4}\/\d{2}\//.test(p)) return 'blog';
  if (/\/(services?|solutions?|offerings?)(\/|$)/.test(p)) return 'service';
  if (/\/(products?|shop|store)(\/|$)/.test(p)) return 'product';
  if (/\/(category|categories|tag|topics?)(\/|$)/.test(p)) return 'category';
  return 'page';
}

export function extractPage(html: string, pageUrl: string, typeHint?: ExtractedPage['page_type']): ExtractedPage {
  const { document: doc } = parseHTML(html) as any;
  const url = new URL(pageUrl);
  const meta = (sel: string) => (doc.querySelector(sel)?.getAttribute('content') || '').trim();

  const title = (doc.querySelector('title')?.textContent || meta('meta[property="og:title"]')).trim();
  const metaDescription = meta('meta[name="description"]') || meta('meta[property="og:description"]');
  const h1s = [...doc.querySelectorAll('h1')].map((e: Element) => (e.textContent || '').trim()).filter(Boolean);
  const h2 = [...doc.querySelectorAll('h2')].map((e: Element) => (e.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 40);
  const h3 = [...doc.querySelectorAll('h3')].map((e: Element) => (e.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 60);

  // JSON-LD
  let author: string | null = meta('meta[name="author"]') || null;
  let published = meta('meta[property="article:published_time"]') || null;
  let modified = meta('meta[property="article:modified_time"]') || null;
  let hasArticleSchema = false;
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]') as Iterable<Element>) {
    try {
      const parsed = JSON.parse(s.textContent || '');
      const nodes = Array.isArray(parsed) ? parsed : parsed['@graph'] ? parsed['@graph'] : [parsed];
      for (const n of nodes) {
        const t = [].concat(n['@type'] || []).join(',');
        if (/Article|BlogPosting|NewsArticle/i.test(t)) {
          hasArticleSchema = true;
          published = published || n.datePublished || null;
          modified = modified || n.dateModified || null;
          const a = n.author;
          author = author || (typeof a === 'string' ? a : Array.isArray(a) ? a[0]?.name : a?.name) || null;
        }
      }
    } catch { /* ignore invalid JSON-LD */ }
  }

  // Main text
  const root = doc.querySelector('main') || doc.querySelector('article') || doc.body;
  const clone = root.cloneNode(true) as Element;
  clone.querySelectorAll('script,style,nav,footer,header,noscript,svg,form,aside,iframe').forEach((el: Element) => el.remove());
  const text = (clone.textContent || '').replace(/\s+/g, ' ').trim();
  const wordCount = text ? text.split(' ').length : 0;

  // Links & images
  const internal = new Set<string>();
  let external = 0;
  for (const a of doc.querySelectorAll('a[href]') as Iterable<Element>) {
    const href = a.getAttribute('href') || '';
    if (/^(mailto:|tel:|javascript:|#)/i.test(href)) continue;
    try {
      const abs = new URL(href, pageUrl);
      if (abs.hostname.replace(/^www\./, '') === url.hostname.replace(/^www\./, '')) {
        abs.hash = '';
        internal.add(abs.toString());
      } else if (abs.protocol.startsWith('http')) external++;
    } catch { /* skip */ }
  }
  const images = [...doc.querySelectorAll('img')]
    .map((i: Element) => ({ url: i.getAttribute('src') || i.getAttribute('data-src') || '', alt: (i.getAttribute('alt') || '').trim() }))
    .filter((i) => i.url)
    .slice(0, 100);

  const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute('href') || '';
  const robotsMeta = meta('meta[name="robots"]').toLowerCase();
  const ogType = meta('meta[property="og:type"]');
  let pageType = detectType(url, ogType, hasArticleSchema);
  // WordPress/Yoast keeps posts at /slug/, so trust the sitemap they came from when the page itself gives no signal
  if (pageType === 'page' && typeHint) pageType = typeHint;

  // ---- Audit ----
  const issues: SeoIssue[] = [];
  let score = 100;
  const add = (pen: number, i: SeoIssue) => { score -= pen; issues.push(i); };

  if (!title) add(20, { issue: 'Missing <title> tag', severity: 'critical', explanation: 'Search engines use the title as the main ranking and snippet signal.', fix: 'Add a unique, descriptive title of 50–60 characters.' });
  else if (title.length < 30 || title.length > 65) add(5, { issue: 'Title length not optimal', severity: 'warning', explanation: `Title is ${title.length} characters; Google typically displays ~50–60.`, fix: 'Rewrite the title to 30–65 characters, keyword first.' });
  if (!metaDescription) add(12, { issue: 'Missing meta description', severity: 'critical', explanation: 'Without it Google auto-generates a snippet, usually with a lower CTR.', fix: 'Write a 120–155 character summary with a call to action.' });
  else if (metaDescription.length < 70 || metaDescription.length > 170) add(4, { issue: 'Meta description length not optimal', severity: 'warning', explanation: `Description is ${metaDescription.length} characters.`, fix: 'Aim for 120–155 characters.' });
  if (h1s.length === 0) add(12, { issue: 'Missing H1', severity: 'critical', explanation: 'The page has no primary heading describing its topic.', fix: 'Add exactly one H1 containing the main keyword.' });
  else if (h1s.length > 1) add(4, { issue: `Multiple H1 tags (${h1s.length})`, severity: 'warning', explanation: 'More than one H1 dilutes the main topic signal.', fix: 'Keep one H1 and demote others to H2.' });
  const noAlt = images.filter((i) => !i.alt).length;
  if (noAlt > 0) add(Math.min(10, noAlt * 2), { issue: `${noAlt} image(s) missing alt text`, severity: 'warning', explanation: 'Alt text is needed for accessibility and image search.', fix: 'Add concise descriptive alt attributes.' });
  if (wordCount < 300 && pageType === 'blog') add(15, { issue: 'Thin article content', severity: 'warning', explanation: `Only ${wordCount} words for a blog article.`, fix: 'Expand to 800+ words with headings, examples and data.' });
  else if (wordCount < 150) add(8, { issue: 'Very little text on page', severity: 'info', explanation: `Only ${wordCount} words of body text were found.`, fix: 'Add descriptive copy if the page is meant to rank.' });
  if (!canonical) add(3, { issue: 'No canonical URL', severity: 'info', explanation: 'A canonical tag prevents duplicate-content ambiguity.', fix: 'Add <link rel="canonical"> pointing to the preferred URL.' });
  if (robotsMeta.includes('noindex')) add(10, { issue: 'Page is set to noindex', severity: 'critical', explanation: 'Search engines are told not to index this page.', fix: 'Remove noindex if the page should appear in search.' });
  if (!doc.querySelector('meta[name="viewport"]')) add(5, { issue: 'Missing viewport meta tag', severity: 'warning', explanation: 'Page may not render well on mobile.', fix: 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.' });
  if (!doc.querySelector('meta[property="og:title"]')) add(2, { issue: 'Missing Open Graph tags', severity: 'info', explanation: 'Shared links will have poor previews.', fix: 'Add og:title, og:description and og:image.' });
  if (internal.size < 3 && pageType !== 'landing_page') add(3, { issue: 'Few internal links', severity: 'info', explanation: `Only ${internal.size} internal links found.`, fix: 'Link to related pages to pass authority and aid discovery.' });

  return {
    url: pageUrl,
    path: url.pathname + (url.search || ''),
    canonical_url: canonical ? new URL(canonical, pageUrl).toString() : pageUrl,
    page_type: pageType,
    title: title || '(untitled)',
    meta_description: metaDescription,
    h1: h1s[0] || '',
    headings: { h2, h3 },
    content_text: text.slice(0, 8000),
    word_count: wordCount,
    reading_time_minutes: Math.max(1, Math.ceil(wordCount / 200)),
    author,
    published_date: published && !isNaN(Date.parse(published)) ? new Date(published).toISOString() : null,
    modified_date: modified && !isNaN(Date.parse(modified)) ? new Date(modified).toISOString() : null,
    categories: [...(doc.querySelectorAll('meta[property="article:section"]') as Iterable<Element>)].map((e) => e.getAttribute('content') || '').filter(Boolean),
    tags: [...(doc.querySelectorAll('meta[property="article:tag"]') as Iterable<Element>)].map((e) => e.getAttribute('content') || '').filter(Boolean),
    keywords: topKeywords(`${title} ${h1s.join(' ')} ${h2.join(' ')} ${text}`),
    internal_links_count: internal.size,
    external_links_count: external,
    internal_links: [...internal].slice(0, 200),
    images,
    seo_score: Math.max(10, Math.min(100, score)),
    seo_issues: issues,
  };
}

export function detectCms(html: string, headers: Headers): 'wordpress' | 'react' | 'php' | 'custom_html' | 'generic' {
  const gen = (html.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)/i)?.[1] || '').toLowerCase();
  if (gen.includes('wordpress') || html.includes('/wp-content/') || html.includes('/wp-json/')) return 'wordpress';
  if (html.includes('id="root"') || html.includes('id="__next"') || html.includes('data-reactroot')) return 'react';
  if ((headers.get('x-powered-by') || '').toLowerCase().includes('php')) return 'php';
  return 'generic';
}
