import React, { useEffect, useState } from 'react';
import { PenTool, Sparkles, Save, Copy, Check, FileText, Download, UploadCloud, CalendarPlus } from 'lucide-react';
import { useSearchParams, Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { callFn, supabase } from '../lib/supabase';
import { PageHeader, Card, ErrorBanner, Notice, inputCls, btnPrimary, btnGhost } from '../components/ui';
import type { GeneratedContent } from '../types';

export const AIBlogWriter: React.FC = () => {
  const { generated, aiIdeas, integrations, currentWorkspace, activeWebsite, canEdit, isAdmin, refresh } = useApp();
  const [params] = useSearchParams();
  const [f, setF] = useState({ title: '', topic: '', audience: '', tone: 'Authoritative & practical', primary_keyword: '', secondary: '', word_count: 1200, objective: '' });
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState<GeneratedContent | null>(null);
  const [ideaId, setIdeaId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const wp = integrations.find((i) => i.provider === 'wordpress' && i.status === 'connected');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const blogs = generated.filter((g) => g.platform === 'blog');

  useEffect(() => {
    const id = params.get('idea');
    const idea = id ? aiIdeas.find((i) => i.id === id) : null;
    if (idea) {
      setIdeaId(idea.id);
      setF((p) => ({ ...p, title: idea.title, topic: idea.topic, audience: idea.target_audience || '', primary_keyword: idea.suggested_keywords[0] || '', secondary: idea.suggested_keywords.slice(1).join(', '), objective: idea.expected_objective || '' }));
    }
  }, [params, aiIdeas]);

  const generate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null); setOk(null);
    try {
      const r = await callFn('ai-generate', {
        action: 'blog', workspace_id: currentWorkspace!.id, website_id: activeWebsite?.id, idea_id: ideaId,
        title: f.title, topic: f.topic, audience: f.audience, tone: f.tone, primary_keyword: f.primary_keyword,
        secondary_keywords: f.secondary.split(',').map((s) => s.trim()).filter(Boolean), word_count: Number(f.word_count), objective: f.objective,
      });
      setActive(r.content); await refresh();
    } catch (x: any) { setErr(x.message); }
    setBusy(false);
  };

  const save = async () => {
    if (!active) return;
    const { error } = await supabase.from('generated_content').update({ body: active.body, title: active.title, meta_title: active.meta_title, meta_description: active.meta_description, word_count: active.body.split(/\s+/).length, updated_at: new Date().toISOString() }).eq('id', active.id);
    if (error) { setErr(error.message); return; }
    const { count } = await supabase.from('content_versions').select('id', { count: 'exact', head: true }).eq('generated_content_id', active.id);
    await supabase.from('content_versions').insert({ generated_content_id: active.id, version_number: (count || 0) + 1, body: active.body });
    setOk('Saved.'); await refresh();
  };

  const sendWp = async (status: 'draft' | 'publish') => {
    if (!active) return;
    setErr(null); setOk(null); await save();
    try {
      const r = await callFn('wordpress', { action: 'publish', workspace_id: currentWorkspace!.id, generated_content_id: active.id, status });
      setOk(status === 'publish' ? `Published: ${r.link}` : `Draft created in WordPress. Edit it here: ${r.edit_link}`); await refresh();
    } catch (x: any) { setErr(x.message); }
  };

  const schedule = async () => {
    if (!active) return;
    const date = prompt('Schedule date (YYYY-MM-DD):', new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
    if (!date) return;
    const { error } = await supabase.from('content_calendar').insert({ workspace_id: currentWorkspace!.id, generated_content_id: active.id, title: active.title, platform: 'blog', scheduled_date: date, status: 'scheduled' });
    if (error) setErr(error.message); else { setOk(`Added to calendar on ${date}.`); await refresh(); }
  };

  const exportMd = () => {
    if (!active) return;
    const fm = `---\ntitle: ${active.title}\nmeta_title: ${active.meta_title || ''}\ndescription: ${active.meta_description || ''}\nkeywords: ${active.keywords.join(', ')}\n---\n\n`;
    const faq = active.faq.length ? `\n\n## FAQ\n\n${active.faq.map((q) => `### ${q.question}\n\n${q.answer}`).join('\n\n')}\n` : '';
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([fm + active.body + faq], { type: 'text/markdown' })); a.download = `${active.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`; a.click();
  };

  return (
    <div className="space-y-6">
      <PageHeader icon={PenTool} kicker="Blog writing studio" title="AI article generator" subtitle="Writes a complete, structured article with Claude, using your brand profile, your existing pages (for internal links) and real Search Console queries for the topic." />
      <ErrorBanner message={err} onClose={() => setErr(null)} /><Notice message={ok} />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-5 p-5 space-y-4">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2">Article parameters</h3>
          <form onSubmit={generate} className="space-y-3 text-xs">
            <div><label className="font-semibold text-slate-700 block mb-1">Working title</label><input required className={inputCls} value={f.title} onChange={set('title')} placeholder="e.g. How to choose a bookkeeping service" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="font-semibold text-slate-700 block mb-1">Core topic</label><input className={inputCls} value={f.topic} onChange={set('topic')} /></div>
              <div><label className="font-semibold text-slate-700 block mb-1">Tone</label>
                <select className={inputCls} value={f.tone} onChange={set('tone')}>{['Authoritative & practical', 'Executive thought leadership', 'Educational step-by-step', 'Technical deep-dive', 'Friendly & conversational'].map((t) => <option key={t}>{t}</option>)}</select></div>
            </div>
            <div><label className="font-semibold text-slate-700 block mb-1">Target audience</label><input className={inputCls} value={f.audience} onChange={set('audience')} placeholder="Defaults to your brand audience" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="font-semibold text-slate-700 block mb-1">Primary keyword</label><input required className={inputCls} value={f.primary_keyword} onChange={set('primary_keyword')} /></div>
              <div><label className="font-semibold text-slate-700 block mb-1">Target words</label><input type="number" min={400} max={3500} step={100} className={inputCls} value={f.word_count} onChange={set('word_count')} /></div>
            </div>
            <div><label className="font-semibold text-slate-700 block mb-1">Secondary keywords (comma separated)</label><input className={inputCls} value={f.secondary} onChange={set('secondary')} /></div>
            <div><label className="font-semibold text-slate-700 block mb-1">Business objective</label><input className={inputCls} value={f.objective} onChange={set('objective')} placeholder="e.g. drive demo requests" /></div>
            <button disabled={busy || !canEdit} className={`${btnPrimary} w-full py-2.5`}><Sparkles className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />{busy ? 'Writing… (30–90s)' : 'Generate article'}</button>
          </form>
          {blogs.length > 0 && (
            <div className="pt-3 border-t border-slate-100">
              <div className="text-[10px] font-bold text-slate-400 uppercase mb-1">Previous drafts</div>
              <div className="space-y-1 max-h-48 overflow-y-auto">{blogs.slice(0, 15).map((g) => <button key={g.id} onClick={() => setActive(g)} className={`w-full text-left text-[11px] px-2 py-1.5 rounded truncate ${active?.id === g.id ? 'bg-blue-50 text-blue-800' : 'hover:bg-slate-50 text-slate-700'}`}>{g.title} <span className="text-slate-400">· {g.status}</span></button>)}</div>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-7 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 mb-4">
            <div className="flex items-center gap-2"><FileText className="w-4 h-4 text-slate-500" /><span className="text-xs font-bold text-slate-800 uppercase tracking-wider">Document</span>{active && <span className="text-[11px] text-slate-400">{active.body.split(/\s+/).length} words · {active.status}</span>}</div>
            {active && (
              <div className="flex flex-wrap items-center gap-2">
                <button onClick={() => { navigator.clipboard.writeText(active.body); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className={btnGhost}>{copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}{copied ? 'Copied' : 'Copy'}</button>
                <button onClick={exportMd} className={btnGhost}><Download className="w-3.5 h-3.5" />.md</button>
                <button onClick={schedule} className={btnGhost}><CalendarPlus className="w-3.5 h-3.5" />Schedule</button>
                <button onClick={save} disabled={!canEdit} className={btnPrimary}><Save className="w-3.5 h-3.5" />Save</button>
                {wp ? (<>
                  <button onClick={() => sendWp('draft')} disabled={!canEdit} className={btnGhost}><UploadCloud className="w-3.5 h-3.5" />WordPress draft</button>
                  {isAdmin && <button onClick={() => confirm('Publish this live on WordPress now?') && sendWp('publish')} className={btnPrimary}>Publish live</button>}
                </>) : <Link to="/integrations" className="text-[11px] text-blue-600">Connect WordPress to publish →</Link>}
              </div>
            )}
          </div>
          {active ? (
            <div className="space-y-4">
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs space-y-1.5">
                <div className="text-slate-500 font-semibold uppercase text-[10px]">Search result preview</div>
                <input className="w-full bg-transparent text-blue-700 font-bold focus:outline-none" value={active.meta_title || ''} onChange={(e) => setActive({ ...active, meta_title: e.target.value })} />
                <div className="text-emerald-700 text-[11px] font-mono truncate">{(activeWebsite?.base_url || 'https://yoursite.com')}/blog/{active.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}</div>
                <textarea rows={2} className="w-full bg-transparent text-slate-600 text-[11px] focus:outline-none resize-none" value={active.meta_description || ''} onChange={(e) => setActive({ ...active, meta_description: e.target.value })} />
                <div className="text-[10px] text-slate-400">{(active.meta_title || '').length}/60 title · {(active.meta_description || '').length}/155 description</div>
              </div>
              <textarea rows={22} value={active.body} onChange={(e) => setActive({ ...active, body: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs font-mono text-slate-800 leading-relaxed focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500" />
              {active.faq?.length > 0 && (
                <div className="pt-2 border-t border-slate-100"><h4 className="text-xs font-bold text-slate-800 mb-2">FAQ (added to the post as an FAQ section)</h4>
                  <div className="space-y-2">{active.faq.map((q, i) => <div key={i} className="bg-slate-50 p-2.5 rounded border border-slate-200 text-xs"><div className="font-semibold text-slate-800">Q: {q.question}</div><div className="text-slate-600 text-[11px] mt-0.5">A: {q.answer}</div></div>)}</div></div>
              )}
            </div>
          ) : (
            <div className="h-96 flex flex-col items-center justify-center text-center text-slate-400"><PenTool className="w-10 h-10 stroke-1 mb-2 text-slate-300" /><h4 className="text-sm font-semibold text-slate-700">Studio ready</h4><p className="text-xs max-w-sm mt-1">Fill in the parameters (or start from an AI recommendation) and press “Generate article”.</p></div>
          )}
        </Card>
      </div>
    </div>
  );
};
