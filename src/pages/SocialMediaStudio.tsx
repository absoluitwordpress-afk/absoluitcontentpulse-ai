import React, { useEffect, useState } from 'react';
import { Share2, Copy, Check, Sparkles, Save, Send, CalendarPlus } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { callFn, supabase } from '../lib/supabase';
import { PageHeader, Card, ErrorBanner, Notice, inputCls, btnPrimary, btnGhost } from '../components/ui';
import type { GeneratedContent } from '../types';

export const SocialMediaStudio: React.FC = () => {
  const { generated, aiIdeas, integrations, currentWorkspace, activeWebsite, canEdit, isAdmin, refresh } = useApp();
  const [params] = useSearchParams();
  const [platform, setPlatform] = useState<'linkedin' | 'facebook' | 'instagram'>('linkedin');
  const [topic, setTopic] = useState('');
  const [tone, setTone] = useState('Tactical & actionable');
  const [active, setActive] = useState<GeneratedContent | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const connected = integrations.find((i) => i.provider === platform && i.status === 'connected');
  const posts = generated.filter((g) => g.platform !== 'blog');

  useEffect(() => {
    const idea = aiIdeas.find((i) => i.id === params.get('idea'));
    if (idea) { setTopic(`${idea.title}. ${idea.reasoning}`.slice(0, 400)); if (idea.platform !== 'blog') setPlatform(idea.platform); }
  }, [params, aiIdeas]);

  const generate = async () => {
    setBusy(true); setErr(null); setOk(null);
    try { const r = await callFn('ai-generate', { action: 'social', workspace_id: currentWorkspace!.id, website_id: activeWebsite?.id, platform, topic, tone }); setActive(r.content); await refresh(); }
    catch (e: any) { setErr(e.message); }
    setBusy(false);
  };
  const save = async () => { if (!active) return; const { error } = await supabase.from('generated_content').update({ body: active.body, word_count: active.body.split(/\s+/).length, updated_at: new Date().toISOString() }).eq('id', active.id); if (error) setErr(error.message); else { setOk('Saved.'); await refresh(); } };
  const publish = async () => {
    if (!active || !confirm(`Post this to ${active.platform} now?`)) return;
    setErr(null); await save();
    try { const r = await callFn('social-oauth', { action: 'publish', workspace_id: currentWorkspace!.id, generated_content_id: active.id }); setOk(`Posted${r.link ? `: ${r.link}` : '.'}`); await refresh(); }
    catch (e: any) { setErr(e.message); }
  };
  const schedule = async () => {
    if (!active) return;
    const date = prompt('Schedule date (YYYY-MM-DD):', new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
    if (!date) return;
    const { error } = await supabase.from('content_calendar').insert({ workspace_id: currentWorkspace!.id, generated_content_id: active.id, title: active.title, platform: active.platform, scheduled_date: date, status: 'scheduled' });
    if (error) setErr(error.message); else { setOk(`Added to calendar on ${date}.`); await refresh(); }
  };
  const cur = active?.platform || platform;

  return (
    <div className="space-y-6">
      <PageHeader icon={Share2} kicker="Social media engine" title="Platform-specific social studio" subtitle="Claude writes native LinkedIn, Facebook and Instagram posts in your brand voice. LinkedIn and Facebook Page posts can be published directly once connected." />
      <ErrorBanner message={err} onClose={() => setErr(null)} /><Notice message={ok} />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-5 p-5 space-y-4 text-xs">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2">Format & topic</h3>
          <div className="grid grid-cols-3 gap-2">{(['linkedin', 'facebook', 'instagram'] as const).map((p) => <button key={p} type="button" onClick={() => setPlatform(p)} className={`py-2 rounded-lg text-xs font-bold uppercase transition ${platform === p ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>{p}</button>)}</div>
          <div><label className="font-semibold text-slate-700 block mb-1">Topic / key takeaway</label><textarea rows={4} className={inputCls} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="What should the post be about?" /></div>
          <div><label className="font-semibold text-slate-700 block mb-1">Tone</label><select className={inputCls} value={tone} onChange={(e) => setTone(e.target.value)}>{['Tactical & actionable', 'Thought leadership', 'Friendly & conversational', 'Bold & contrarian', 'Educational'].map((t) => <option key={t}>{t}</option>)}</select></div>
          <button onClick={generate} disabled={busy || !topic.trim() || !canEdit} className={`${btnPrimary} w-full py-2.5`}><Sparkles className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />{busy ? 'Writing…' : 'Generate post'}</button>
          {posts.length > 0 && <div className="pt-3 border-t border-slate-100"><div className="text-[10px] font-bold text-slate-400 uppercase mb-1">Saved posts</div>
            <div className="space-y-1 max-h-48 overflow-y-auto">{posts.slice(0, 15).map((g) => <button key={g.id} onClick={() => setActive(g)} className={`w-full text-left text-[11px] px-2 py-1.5 rounded truncate ${active?.id === g.id ? 'bg-blue-50 text-blue-800' : 'hover:bg-slate-50 text-slate-700'}`}><b className="uppercase">{g.platform}</b> · {g.title} <span className="text-slate-400">· {g.status}</span></button>)}</div></div>}
        </Card>
        <Card className="lg:col-span-7 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 mb-4">
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">Preview ({cur})</span>
            {active && <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => { navigator.clipboard.writeText(active.body); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className={btnGhost}>{copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}Copy</button>
              <button onClick={schedule} className={btnGhost}><CalendarPlus className="w-3.5 h-3.5" />Schedule</button>
              <button onClick={save} disabled={!canEdit} className={btnPrimary}><Save className="w-3.5 h-3.5" />Save</button>
              {active.platform !== 'instagram' && (connected && isAdmin ? <button onClick={publish} className={btnPrimary}><Send className="w-3.5 h-3.5" />Post now</button> : !connected && <Link to="/integrations" className="text-[11px] text-blue-600">Connect {active.platform} to post →</Link>)}
            </div>}
          </div>
          {active ? <textarea rows={16} value={active.body} onChange={(e) => setActive({ ...active, body: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-800 leading-relaxed focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500" />
            : <div className="h-64 flex items-center justify-center text-slate-400 text-xs">Choose a network, describe the topic and press “Generate post”.</div>}
          {active?.platform === 'instagram' && <p className="text-[11px] text-slate-400 mt-2">Instagram’s API requires an image or video, so captions are copied/scheduled rather than auto-posted.</p>}
        </Card>
      </div>
    </div>
  );
};
