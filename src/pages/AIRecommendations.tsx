import React, { useState } from 'react';
import { Sparkles, ArrowRight, CheckCircle, XCircle, TrendingUp } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { callFn, supabase } from '../lib/supabase';
import { PageHeader, Card, EmptyState, ErrorBanner, btnPrimary, fmt } from '../components/ui';

export const AIRecommendations: React.FC = () => {
  const { aiIdeas, currentWorkspace, activeWebsite, canEdit, refresh, pages } = useApp();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [show, setShow] = useState<'active' | 'dismissed'>('active');

  const generate = async () => {
    setBusy(true); setErr(null);
    try { await callFn('ai-generate', { action: 'ideas', workspace_id: currentWorkspace!.id, website_id: activeWebsite?.id }); await refresh(); }
    catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const setStatus = async (id: string, status: string) => {
    const { error } = await supabase.from('content_ideas').update({ status }).eq('id', id);
    if (error) setErr(error.message); else await refresh();
  };
  const list = aiIdeas.filter((i) => (show === 'active' ? i.status !== 'rejected' : i.status === 'rejected'));

  return (
    <div className="space-y-6">
      <PageHeader icon={Sparkles} color="text-violet-600" kicker="AI content intelligence" title="Data-backed recommendations"
        subtitle="Claude analyses your crawled pages, Search Console queries and existing content plus your brand profile, and proposes what to publish next with the evidence behind each idea."
        actions={<button onClick={generate} disabled={busy || !canEdit} className={btnPrimary}><Sparkles className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />{busy ? 'Analysing your data…' : aiIdeas.length ? 'Generate more' : 'Generate recommendations'}</button>} />
      <ErrorBanner message={err} onClose={() => setErr(null)} />
      <div className="flex gap-1">{(['active', 'dismissed'] as const).map((t) => <button key={t} onClick={() => setShow(t)} className={`text-xs font-semibold px-3 py-1.5 rounded-lg capitalize ${show === t ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{t}</button>)}</div>

      {list.length === 0 ? (
        <EmptyState icon={Sparkles} title={show === 'active' ? 'No recommendations yet' : 'Nothing dismissed'} body={pages.length ? 'Press “Generate recommendations” — it takes about 20 seconds.' : 'Crawl your website first so recommendations are grounded in real data.'} cta={pages.length ? undefined : { to: '/websites', label: 'Go to Website Analyzer' }} />
      ) : (
        <div className="space-y-4">
          {list.map((idea) => (
            <Card key={idea.id} className="p-6 space-y-4 hover:border-violet-300 transition">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <span className="bg-violet-100 text-violet-800 text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase">{idea.platform}</span>
                  <span className="bg-slate-100 text-slate-700 text-[10px] font-semibold px-2 py-0.5 rounded">{idea.content_type}</span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${idea.priority === 'high' ? 'bg-rose-100 text-rose-800' : idea.priority === 'medium' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-600'}`}>{idea.priority} priority</span>
                  {idea.status !== 'pending' && <span className="text-[10px] font-bold px-2 py-0.5 rounded uppercase bg-emerald-100 text-emerald-800">{idea.status.replace('_', ' ')}</span>}
                </div>
                <div className="text-xs text-slate-500">Confidence <span className="font-extrabold text-violet-600 font-mono">{Math.round(idea.confidence_score * 100)}%</span></div>
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">{idea.title}</h3>
                <p className="text-xs text-slate-500 mt-0.5">Audience: <b className="text-slate-700">{idea.target_audience || '—'}</b> · Objective: <b className="text-slate-700">{idea.expected_objective || '—'}</b></p>
              </div>
              <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-200 text-xs space-y-2">
                <div className="font-semibold text-slate-900 flex items-center gap-1.5"><TrendingUp className="w-3.5 h-3.5 text-blue-600" />Why this, and the evidence</div>
                <p className="text-[11px] leading-relaxed text-slate-600">{idea.reasoning}</p>
                {idea.supporting_metrics && Object.keys(idea.supporting_metrics).length > 0 && (
                  <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-4 gap-y-1 pt-1">
                    {idea.supporting_metrics.reference_page && <span>Reference: <b className="text-slate-700">{idea.supporting_metrics.reference_page}</b></span>}
                    {idea.supporting_metrics.impressions != null && <span>Impressions: <b className="text-slate-700">{fmt(idea.supporting_metrics.impressions)}</b></span>}
                    {idea.supporting_metrics.position != null && <span>Position: <b className="text-slate-700">{idea.supporting_metrics.position}</b></span>}
                    {idea.supporting_metrics.ctr != null && <span>CTR: <b className="text-slate-700">{(idea.supporting_metrics.ctr * 100).toFixed(1)}%</b></span>}
                    {idea.supporting_metrics.note && <span>{idea.supporting_metrics.note}</span>}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">{idea.suggested_keywords.map((kw) => <span key={kw} className="text-[10px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded font-mono">#{kw}</span>)}</div>
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <div className="flex gap-2">
                  {show === 'active' ? (<>
                    <button onClick={() => setStatus(idea.id, 'saved')} disabled={!canEdit} className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1.5"><CheckCircle className="w-3.5 h-3.5 text-emerald-600" />Save</button>
                    <button onClick={() => setStatus(idea.id, 'rejected')} disabled={!canEdit} className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold rounded-lg flex items-center gap-1.5"><XCircle className="w-3.5 h-3.5 text-slate-400" />Dismiss</button>
                  </>) : <button onClick={() => setStatus(idea.id, 'pending')} className="px-3 py-1.5 bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg">Restore</button>}
                </div>
                <button onClick={() => navigate(`/content-studio/${idea.platform === 'blog' ? 'blog' : 'social'}?idea=${idea.id}`)} className="px-4 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5">
                  {idea.platform === 'blog' ? 'Write the article' : 'Write the post'}<ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
