import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Globe, CheckCircle2, AlertTriangle, ExternalLink, RefreshCw, PlusCircle, FileCode2, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { callFn, supabase } from '../lib/supabase';
import { PageHeader, Card, EmptyState, ErrorBanner, Notice, inputCls, btnPrimary, btnGhost } from '../components/ui';
import type { WebsitePage } from '../types';

function normalizeSite(input: string) {
  let u = input.trim();
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  const url = new URL(u);
  return { base_url: url.origin, domain: url.hostname.replace(/^www\./, '') };
}

export const WebsiteAnalyzer: React.FC = () => {
  const { currentWorkspace, activeWebsite, websites, setActiveWebsite, pages, crawlJob, canEdit, isAdmin, refresh } = useApp();
  const [params] = useSearchParams();
  const [siteInput, setSiteInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [limit, setLimit] = useState(120);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [selected, setSelected] = useState<WebsitePage | null>(null);
  const [filter, setFilter] = useState('all');
  const q = (params.get('q') || '').toLowerCase();
  const crawling = crawlJob && (crawlJob.status === 'pending' || crawlJob.status === 'running') && Date.now() - new Date(crawlJob.created_at).getTime() < 15 * 60_000;

  const addSite = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null); setBusy(true);
    try {
      const s = normalizeSite(siteInput);
      const { data, error } = await supabase.from('websites').insert({ workspace_id: currentWorkspace!.id, ...s }).select('id').single();
      if (error) throw new Error(error.code === '23505' ? 'This website is already added.' : error.message);
      await refresh();
      setActiveWebsite(data.id);
      setSiteInput('');
      await startCrawl(data.id);
    } catch (x: any) { setErr(x.message); }
    setBusy(false);
  };

  const startCrawl = async (websiteId: string, url?: string) => {
    setErr(null); setOk(null);
    try {
      const base = { workspace_id: currentWorkspace!.id, website_id: websiteId, limit, url };
      let r = await callFn('crawl-website', base);
      if (r.already_running) { setOk('A crawl is already running.'); await refresh(); return; }
      setOk(url ? 'Analyzing page…' : 'Crawl started — pages appear below as they are analyzed.');
      // each call crawls one small batch; keep calling until the server reports it is done
      for (let i = 0; i < 60 && !r.done; i++) {
        await refresh();
        r = await callFn('crawl-website', { ...base, job_id: r.job_id, queue: r.queue, seen: r.seen, processed: r.processed });
      }
      setOk(url ? 'Page analysis finished.' : 'Crawl finished.');
      await refresh();
    } catch (x: any) { setErr(x.message); await refresh(); }
  };

  const removeSite = async () => {
    if (!activeWebsite || !confirm(`Remove ${activeWebsite.domain} and all its crawled data?`)) return;
    const { error } = await supabase.from('websites').delete().eq('id', activeWebsite.id);
    if (error) setErr(error.message); else { setSelected(null); await refresh(); }
  };

  const shown = useMemo(() => pages.filter((p) => {
    if (q && !`${p.title} ${p.url}`.toLowerCase().includes(q)) return false;
    if (filter === 'issues') return p.seo_issues.some((i) => i.severity !== 'info');
    if (filter === 'errors') return p.status_code >= 400;
    if (filter !== 'all') return p.page_type === filter;
    return true;
  }), [pages, q, filter]);

  const issueSummary = useMemo(() => {
    const m = new Map<string, number>();
    pages.forEach((p) => p.seo_issues.forEach((i) => { const k = /^\d+ image/.test(i.issue) ? 'Images missing alt text' : i.issue; m.set(k, (m.get(k) || 0) + 1); }));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [pages]);

  if (!websites.length) {
    return (
      <div className="space-y-6 max-w-2xl">
        <PageHeader icon={Globe} kicker="Get started" title="Add your website" subtitle="We'll read your sitemap and pages, audit SEO on each page and build the content graph that powers everything else." />
        <Card className="p-5 space-y-3">
          <form onSubmit={addSite} className="flex gap-2">
            <input className={inputCls} placeholder="yourdomain.com" value={siteInput} onChange={(e) => setSiteInput(e.target.value)} required />
            <button disabled={busy || !canEdit} className={btnPrimary}><PlusCircle className="w-4 h-4" />{busy ? 'Adding…' : 'Add & crawl'}</button>
          </form>
          <ErrorBanner message={err} />
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader icon={Globe} kicker="Crawler & SEO audit" title="Website Analyzer" subtitle="Real crawl of your sitemap and pages (robots.txt respected, private networks blocked). Click a page to inspect what was extracted."
        actions={<span className="text-xs text-slate-600">Pages: <b className="bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full">{pages.length}</b>{activeWebsite && <> &nbsp;Health: <b>{activeWebsite.last_crawled_at ? `${activeWebsite.health_score}/100` : '—'}</b></>}</span>} />

      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select className={`${inputCls} !w-auto`} value={activeWebsite?.id} onChange={(e) => { setActiveWebsite(e.target.value); setSelected(null); }}>
            {websites.map((w) => <option key={w.id} value={w.id}>{w.domain}</option>)}
          </select>
          <select className={`${inputCls} !w-auto`} value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
            {[25, 60, 120, 250].map((n) => <option key={n} value={n}>up to {n} pages</option>)}
          </select>
          <button disabled={!canEdit || !!crawling} onClick={() => activeWebsite && startCrawl(activeWebsite.id)} className={btnPrimary}>
            <RefreshCw className={`w-3.5 h-3.5 ${crawling ? 'animate-spin' : ''}`} />{crawling ? 'Crawling…' : 'Crawl whole site'}
          </button>
          {isAdmin && <button onClick={removeSite} className={btnGhost}><Trash2 className="w-3.5 h-3.5" />Remove</button>}
          <form onSubmit={(e) => { e.preventDefault(); if (activeWebsite) startCrawl(activeWebsite.id, urlInput).then(() => setUrlInput('')); }} className="flex gap-2 flex-1 min-w-[260px]">
            <input type="url" className={inputCls} placeholder={`Analyze one URL on ${activeWebsite?.domain}…`} value={urlInput} onChange={(e) => setUrlInput(e.target.value)} />
            <button disabled={!canEdit || !urlInput || !!crawling} className={btnGhost}>Analyze</button>
          </form>
        </div>
        <form onSubmit={addSite} className="flex gap-2 pt-2 border-t border-slate-100">
          <input className={inputCls} placeholder="Add another website (domain.com)" value={siteInput} onChange={(e) => setSiteInput(e.target.value)} />
          <button disabled={busy || !siteInput || !canEdit} className={btnGhost}><PlusCircle className="w-3.5 h-3.5" />Add</button>
        </form>
        {crawling && crawlJob && <Notice tone="info" message={`Crawling… ${crawlJob.pages_processed} pages analyzed (${crawlJob.pages_discovered} discovered).`} />}
        {crawlJob?.status === 'failed' && <ErrorBanner message={`Last crawl failed: ${crawlJob.errors?.slice(-1)[0]?.error || 'unknown error'}`} />}
        {crawlJob?.status === 'completed' && crawlJob.errors?.length > 0 && <Notice tone="info" message={`Last crawl finished with ${crawlJob.errors.length} unreachable page(s), e.g. ${crawlJob.errors[0].url} (${crawlJob.errors[0].error}).`} />}
        <ErrorBanner message={err} />
        <Notice message={ok} />
        {activeWebsite && (
          <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-5 gap-y-1">
            <span>CMS: <b>{activeWebsite.cms_type}</b></span>
            <span>robots.txt: <b>{activeWebsite.robots_txt_status}</b></span>
            <span>Sitemap: <b>{activeWebsite.sitemap_url || 'not found (links followed instead)'}</b></span>
            <span>Last crawl: <b>{activeWebsite.last_crawled_at ? new Date(activeWebsite.last_crawled_at).toLocaleString() : 'never'}</b></span>
          </div>
        )}
      </Card>

      {issueSummary.length > 0 && (
        <Card className="p-4">
          <div className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">Most common issues across the site</div>
          <div className="flex flex-wrap gap-2">{issueSummary.map(([k, n]) => <span key={k} className="text-[11px] bg-amber-50 border border-amber-200 text-amber-800 rounded px-2 py-1">{k} <b>×{n}</b></span>)}</div>
        </Card>
      )}

      {pages.length === 0 ? (
        <EmptyState title={crawling ? 'Crawl in progress…' : 'No pages crawled yet'} body="Press “Crawl whole site” to discover and audit your pages." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Discovered pages {q && <span className="normal-case text-slate-400">· search “{q}”</span>}</h3>
              <select className={`${inputCls} !w-auto`} value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="all">All</option><option value="issues">With issues</option><option value="errors">Broken (4xx/5xx)</option>
                <option value="blog">Blog</option><option value="service">Service</option><option value="landing_page">Landing</option><option value="page">Other</option>
              </select>
            </div>
            <div className="overflow-x-auto max-h-[560px]">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 text-slate-500 font-semibold uppercase text-[10px] border-b border-slate-200 sticky top-0">
                  <tr><th className="px-4 py-3">Page</th><th className="px-3 py-3">Type</th><th className="px-3 py-3">Words</th><th className="px-3 py-3">SEO</th><th className="px-3 py-3" /></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map((p) => (
                    <tr key={p.id} onClick={() => setSelected(p)} className={`cursor-pointer hover:bg-slate-50 ${selected?.id === p.id ? 'bg-blue-50/50' : ''}`}>
                      <td className="px-4 py-3 max-w-xs"><div className="font-semibold text-slate-900 truncate">{p.title}</div><div className="text-[11px] text-slate-400 truncate font-mono">{p.path}</div></td>
                      <td className="px-3 py-3"><span className="text-[10px] font-bold px-2 py-0.5 rounded uppercase bg-slate-100 text-slate-700">{p.page_type.replace('_', ' ')}</span></td>
                      <td className="px-3 py-3 font-mono">{p.word_count}</td>
                      <td className="px-3 py-3"><span className={`text-[11px] font-bold px-2 py-0.5 rounded ${p.status_code >= 400 ? 'bg-rose-100 text-rose-800' : p.seo_score >= 85 ? 'bg-emerald-100 text-emerald-800' : p.seo_score >= 65 ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'}`}>{p.status_code >= 400 ? p.status_code : `${p.seo_score}`}</span></td>
                      <td className="px-3 py-3 text-right"><a href={p.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-slate-400 hover:text-blue-600"><ExternalLink className="w-3.5 h-3.5" /></a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2 border-b border-slate-100 pb-3"><FileCode2 className="w-4 h-4 text-blue-600" />Page inspector</h3>
            {selected ? (
              <div className="space-y-4 text-xs">
                <div><label className="text-[10px] font-bold text-slate-400 uppercase">Title</label><div className="font-semibold text-slate-800 mt-0.5">{selected.title}</div></div>
                <div><label className="text-[10px] font-bold text-slate-400 uppercase">H1</label><div className="text-slate-800 mt-0.5">{selected.h1 || 'No H1 detected'}</div></div>
                <div><label className="text-[10px] font-bold text-slate-400 uppercase">Meta description</label><p className="text-slate-600 text-[11px] mt-0.5 bg-slate-50 p-2 rounded border border-slate-100">{selected.meta_description || 'Missing'}</p></div>
                <div><label className="text-[10px] font-bold text-slate-400 uppercase">H2 headings ({selected.headings.h2.length})</label>
                  <ul className="mt-1 space-y-1">{selected.headings.h2.slice(0, 12).map((h, i) => <li key={i} className="text-[11px] text-slate-700 bg-slate-50 px-2 py-1 rounded truncate">• {h}</li>)}</ul></div>
                {selected.keywords.length > 0 && <div className="flex flex-wrap gap-1">{selected.keywords.map((k) => <span key={k} className="text-[10px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-mono">{k}</span>)}</div>}
                <div>
                  <label className="text-[10px] font-bold text-slate-400 uppercase">Audit findings</label>
                  <div className="mt-1 space-y-2">
                    {selected.seo_issues.length === 0 ? (
                      <div className="flex items-center gap-1.5 text-emerald-600 font-medium text-[11px] bg-emerald-50 p-2 rounded"><CheckCircle2 className="w-3.5 h-3.5" />No issues found.</div>
                    ) : selected.seo_issues.map((i, idx) => (
                      <div key={idx} className={`p-2.5 rounded border text-[11px] ${i.severity === 'critical' ? 'bg-rose-50 border-rose-100' : i.severity === 'warning' ? 'bg-amber-50 border-amber-100' : 'bg-slate-50 border-slate-200'}`}>
                        <div className="font-bold text-slate-800 flex items-center gap-1"><AlertTriangle className="w-3 h-3" />{i.issue}</div>
                        <div className="text-slate-600 mt-1">{i.explanation}</div>
                        <div className="text-blue-700 font-semibold mt-1">Fix: {i.fix}</div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-100 flex justify-between text-[11px] text-slate-500">
                  <span>Internal links: <b>{selected.internal_links_count}</b></span><span>External: <b>{selected.external_links_count}</b></span><span>Images: <b>{selected.images.length}</b></span>
                </div>
              </div>
            ) : <p className="text-xs text-slate-400">Select a page to inspect its extracted data.</p>}
          </Card>
        </div>
      )}
    </div>
  );
};
