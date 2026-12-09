import React, { useState } from 'react';
import { FileText, ExternalLink, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { callFn } from '../lib/supabase';
import { PageHeader, Card, EmptyState, ErrorBanner, Notice, btnPrimary, fmt } from '../components/ui';

const S = ({ v }: { v: number | null }) => <span className="font-mono">{v === null ? '—' : `${v}`}</span>;

export const ContentHub: React.FC = () => {
  const { contentItems, integrations, currentWorkspace, canEdit, refresh } = useApp();
  const wp = integrations.find((i) => i.provider === 'wordpress' && i.status === 'connected');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const importWp = async () => {
    setBusy(true); setErr(null); setOk(null);
    try { const r = await callFn('wordpress', { action: 'import', workspace_id: currentWorkspace!.id }); setOk(`Imported ${r.imported} posts from WordPress.`); await refresh(); }
    catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader icon={FileText} kicker="Content intelligence" title="Blog & Content Performance Hub"
        subtitle="Every published article and social post, scored on SEO (from your crawl) and traffic, engagement and conversions (from GA4 once connected)."
        actions={wp && canEdit ? <button onClick={importWp} disabled={busy} className={btnPrimary}><RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />Import from WordPress</button> : undefined} />
      <ErrorBanner message={err} /><Notice message={ok} />
      {contentItems.length === 0 ? (
        <EmptyState title="No content yet" body="Blog pages found by the crawler show up here automatically. You can also connect WordPress to import posts, or publish AI-written articles." cta={{ to: '/websites', label: 'Crawl your website' }} />
      ) : (
        <Card className="overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between"><h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Catalog ({contentItems.length})</h3>
            <span className="text-[11px] text-slate-400">“—” = no data yet (connect GA4 for traffic, engagement, conversion)</span></div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-500 font-semibold uppercase text-[10px] border-b border-slate-200">
                <tr><th className="px-4 py-3">Title</th><th className="px-3 py-3">Channel</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">Views 28d</th><th className="px-3 py-3 text-right">Traffic</th><th className="px-3 py-3 text-right">Engage</th><th className="px-3 py-3 text-right">SEO</th><th className="px-3 py-3 text-right">Leads</th><th className="px-3 py-3 text-right">Overall</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {contentItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-900 max-w-sm"><div className="truncate">{item.title}</div>
                      {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-[11px] text-blue-500 hover:underline flex items-center gap-1"><span className="truncate">{item.url}</span><ExternalLink className="w-3 h-3 shrink-0" /></a>}</td>
                    <td className="px-3 py-3"><span className="text-[10px] font-bold px-2 py-0.5 rounded uppercase bg-slate-100 text-slate-700">{item.platform}</span></td>
                    <td className="px-3 py-3 capitalize">{item.status}</td>
                    <td className="px-3 py-3 text-right font-mono">{fmt(item.views)}</td>
                    <td className="px-3 py-3 text-right"><S v={item.traffic_score} /></td>
                    <td className="px-3 py-3 text-right"><S v={item.engagement_score} /></td>
                    <td className="px-3 py-3 text-right"><S v={item.seo_score} /></td>
                    <td className="px-3 py-3 text-right font-mono text-emerald-700 font-bold">{item.leads}</td>
                    <td className="px-3 py-3 text-right">{item.overall_score === null ? '—' : <span className="text-xs font-bold text-blue-600 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded">{item.overall_score}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 text-[11px] text-slate-400 border-t border-slate-100">Overall = 30% traffic · 25% engagement · 20% SEO · 25% conversion, using only the scores that exist. Traffic/engagement/conversion are percentile ranks within this workspace’s content. <Link to="/integrations" className="text-blue-600">Connect GA4</Link></div>
        </Card>
      )}
    </div>
  );
};
