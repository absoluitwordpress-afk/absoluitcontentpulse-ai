import React, { useMemo, useState } from 'react';
import { Search, Download } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { PageHeader, Card, EmptyState, fmt, btnGhost, downloadCsv, inputCls } from '../components/ui';

const LABEL: Record<string, string> = { page_one_striking_distance: 'Striking distance', high_impression_low_ctr: 'High impressions, low CTR', none: 'Other' };

export const SEOOpportunities: React.FC = () => {
  const { keywords, pages, activeWebsite } = useApp();
  const [tab, setTab] = useState<'all' | 'page_one_striking_distance' | 'high_impression_low_ctr'>('page_one_striking_distance');
  const [q, setQ] = useState('');

  const totals = useMemo(() => {
    const clicks = keywords.reduce((s, k) => s + k.clicks, 0), imp = keywords.reduce((s, k) => s + k.impressions, 0);
    const pos = imp ? keywords.reduce((s, k) => s + k.average_position * k.impressions, 0) / imp : 0;
    return { clicks, imp, pos, ctr: imp ? clicks / imp : 0 };
  }, [keywords]);
  const rows = useMemo(() => keywords.filter((k) => (tab === 'all' || k.opportunity_type === tab) && (!q || k.query.toLowerCase().includes(q.toLowerCase()))).slice(0, 300), [keywords, tab, q]);
  const crawlIssues = useMemo(() => pages.filter((p) => p.status_code < 400 && p.seo_issues.some((i) => i.severity === 'critical')).slice(0, 15), [pages]);

  return (
    <div className="space-y-6">
      <PageHeader icon={Search} color="text-violet-600" kicker="Search performance" title="SEO Opportunities"
        subtitle="Queries ranking just off page one (positions 8–20) or ranking well but under-clicked, from your Search Console data (last 28 days)."
        actions={keywords.length ? <button className={btnGhost} onClick={() => downloadCsv(`seo-opportunities-${activeWebsite?.domain}.csv`, [['query', 'page', 'clicks', 'impressions', 'ctr', 'position', 'type'], ...keywords.map((k) => [k.query, k.page_url, k.clicks, k.impressions, k.ctr, k.average_position, k.opportunity_type])])}><Download className="w-3.5 h-3.5" />CSV</button> : undefined} />

      {keywords.length === 0 ? (
        <EmptyState title="Search Console is not connected yet" body="Connect Google Search Console and run a sync to see real queries, impressions, CTR and ranking positions." cta={{ to: '/integrations', label: 'Connect Search Console' }} />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[['Clicks', fmt(totals.clicks)], ['Impressions', fmt(totals.imp)], ['Avg CTR', `${(totals.ctr * 100).toFixed(2)}%`], ['Avg position', totals.pos.toFixed(1)]].map(([l, v]) => (
              <Card key={l} className="p-4"><div className="text-xs text-slate-500">{l}</div><div className="text-2xl font-bold text-slate-800">{v}</div></Card>
            ))}
          </div>
          <Card className="overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-2 justify-between">
              <div className="flex gap-1">
                {(['page_one_striking_distance', 'high_impression_low_ctr', 'all'] as const).map((t) => (
                  <button key={t} onClick={() => setTab(t)} className={`text-xs font-semibold px-3 py-1.5 rounded-lg ${tab === t ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{t === 'all' ? 'All queries' : LABEL[t]} {t !== 'all' && <span className="opacity-70">({keywords.filter((k) => k.opportunity_type === t).length})</span>}</button>
                ))}
              </div>
              <input className={`${inputCls} !w-56`} placeholder="Filter queries…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <div className="overflow-x-auto max-h-[560px]">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 text-slate-500 font-semibold uppercase text-[10px] border-b border-slate-200 sticky top-0"><tr><th className="px-4 py-3">Query</th><th className="px-3 py-3">Page</th><th className="px-3 py-3 text-right">Clicks</th><th className="px-3 py-3 text-right">Impr.</th><th className="px-3 py-3 text-right">CTR</th><th className="px-3 py-3 text-right">Pos.</th><th className="px-3 py-3">Type</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((k) => (
                    <tr key={k.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{k.query}</td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-400 truncate max-w-xs">{k.page_url?.replace(/^https?:\/\/[^/]+/, '')}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{fmt(k.clicks)}</td><td className="px-3 py-2.5 text-right font-mono">{fmt(k.impressions)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-blue-600">{(k.ctr * 100).toFixed(2)}%</td><td className="px-3 py-2.5 text-right font-mono font-bold">{k.average_position.toFixed(1)}</td>
                      <td className="px-3 py-2.5"><span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${k.opportunity_type === 'page_one_striking_distance' ? 'bg-emerald-100 text-emerald-800' : k.opportunity_type === 'high_impression_low_ctr' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>{LABEL[k.opportunity_type || 'none']}</span></td>
                    </tr>
                  ))}
                  {rows.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No queries in this category.</td></tr>}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {crawlIssues.length > 0 && (
        <Card className="p-5">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">Technical SEO fixes from your crawl</h3>
          <div className="space-y-2">{crawlIssues.map((p) => (
            <div key={p.id} className="text-xs border border-rose-100 bg-rose-50/50 rounded-lg p-3"><div className="font-semibold text-slate-800 truncate">{p.title} <span className="font-mono text-slate-400 font-normal">{p.path}</span></div>
              <div className="text-slate-600 mt-1">{p.seo_issues.filter((i) => i.severity === 'critical').map((i) => i.issue).join(' · ')}</div></div>
          ))}</div>
          <Link to="/websites" className="text-xs text-blue-600 font-semibold mt-3 inline-block">Open Website Analyzer →</Link>
        </Card>
      )}
    </div>
  );
};
