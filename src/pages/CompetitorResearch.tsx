import React, { useState } from 'react';
import { Target, Search, RefreshCw, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { callFn, supabase } from '../lib/supabase';
import { PageHeader, Card, EmptyState, ErrorBanner, inputCls, btnPrimary, btnGhost } from '../components/ui';

export const CompetitorResearch: React.FC = () => {
  const { competitors, currentWorkspace, canEdit, refresh } = useApp();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const analyze = async (payload: { url?: string; competitor_id?: string }) => {
    setBusy(payload.competitor_id || 'new'); setErr(null);
    try { await callFn('competitor-analyze', { workspace_id: currentWorkspace!.id, ...payload }); setUrl(''); await refresh(); }
    catch (e: any) { setErr(e.message); }
    setBusy(null);
  };
  const remove = async (id: string) => { if (!confirm('Remove this competitor?')) return; await supabase.from('competitor_websites').delete().eq('id', id); await refresh(); };

  return (
    <div className="space-y-6">
      <PageHeader icon={Target} kicker="Market benchmarking" title="Competitor content research" subtitle="Analyses a competitor's public sitemap and articles only: publishing cadence, topics and content gaps versus your site. Nothing private is accessed, and no traffic numbers are guessed." />
      <Card className="p-5">
        <form onSubmit={(e) => { e.preventDefault(); analyze({ url }); }} className="flex gap-2">
          <div className="relative flex-1"><Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" /><input required className={`${inputCls} !pl-9`} placeholder="competitor.com" value={url} onChange={(e) => setUrl(e.target.value)} /></div>
          <button disabled={busy !== null || !canEdit} className={btnPrimary}>{busy === 'new' ? 'Analysing… (up to 60s)' : 'Analyse competitor'}</button>
        </form>
        <div className="mt-3"><ErrorBanner message={err} /></div>
      </Card>
      {competitors.length === 0 ? <EmptyState icon={Target} title="No competitors analysed yet" body="Enter a competitor's domain above. We'll read their sitemap, sample their recent articles and compare their topics with your pages." /> : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {competitors.map((c) => (
            <Card key={c.id} className="p-5 space-y-4">
              <div className="flex items-start justify-between"><div><h3 className="text-sm font-bold text-slate-900">{c.name || c.domain}</h3><a href={c.base_url} target="_blank" rel="noopener noreferrer" className="text-[11px] text-blue-600 font-mono">{c.domain}</a></div>
                <div className="flex gap-1"><button onClick={() => analyze({ competitor_id: c.id })} disabled={busy !== null || !canEdit} className={btnGhost}><RefreshCw className={`w-3.5 h-3.5 ${busy === c.id ? 'animate-spin' : ''}`} />Refresh</button><button onClick={() => remove(c.id)} className={btnGhost}><Trash2 className="w-3.5 h-3.5" /></button></div></div>
              <div className="grid grid-cols-2 gap-3 text-xs"><div className="bg-slate-50 rounded-lg p-3 border border-slate-100"><div className="text-slate-500">Public articles found</div><div className="text-xl font-bold text-slate-800">{c.public_blogs_count}</div></div><div className="bg-slate-50 rounded-lg p-3 border border-slate-100"><div className="text-slate-500">Publishing cadence</div><div className="text-sm font-bold text-slate-800 mt-1 capitalize">{c.publishing_frequency}</div></div></div>
              {c.top_topics.length > 0 && <div><div className="text-[10px] font-bold text-slate-400 uppercase mb-1">Topics they cover</div><div className="flex flex-wrap gap-1.5">{c.top_topics.map((t) => <span key={t} className="text-[11px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded">{t}</span>)}</div></div>}
              {c.content_gaps.length > 0 && <div><div className="text-[10px] font-bold text-slate-400 uppercase mb-1">Content gaps for you</div><ul className="space-y-1.5">{c.content_gaps.map((g, i) => <li key={i} className="text-xs bg-emerald-50 border border-emerald-100 rounded p-2"><b className="text-emerald-900">{g.topic}</b><div className="text-slate-600 text-[11px]">{g.why}</div></li>)}</ul></div>}
              <div className="text-[10px] text-slate-400">Analysed {c.last_analyzed_at ? new Date(c.last_analyzed_at).toLocaleString() : '—'}</div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
