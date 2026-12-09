import React, { useMemo, useState } from 'react';
import { Calendar as CalIcon, ChevronLeft, ChevronRight, Plus, Trash2, Check } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { supabase } from '../lib/supabase';
import { PageHeader, Card, ErrorBanner, inputCls, btnPrimary } from '../components/ui';

const COLORS: Record<string, string> = { blog: 'bg-blue-100 text-blue-800', linkedin: 'bg-sky-100 text-sky-800', facebook: 'bg-indigo-100 text-indigo-800', instagram: 'bg-pink-100 text-pink-800', website: 'bg-slate-100 text-slate-700' };

export const ContentCalendar: React.FC = () => {
  const { calendar, aiIdeas, currentWorkspace, canEdit, refresh } = useApp();
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [form, setForm] = useState({ title: '', platform: 'blog', date: new Date().toISOString().slice(0, 10), time: '09:00', notes: '' });
  const [err, setErr] = useState<string | null>(null);

  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7)); // Monday start
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  }, [month]);
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    const { error } = await supabase.from('content_calendar').insert({ workspace_id: currentWorkspace!.id, title: form.title, platform: form.platform, scheduled_date: form.date, scheduled_time: form.time, notes: form.notes || null, status: 'scheduled' });
    if (error) setErr(error.message); else { setForm({ ...form, title: '', notes: '' }); await refresh(); }
  };
  const update = async (id: string, patch: Record<string, unknown>) => { const { error } = await supabase.from('content_calendar').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id); if (error) setErr(error.message); else await refresh(); };
  const del = async (id: string) => { const { error } = await supabase.from('content_calendar').delete().eq('id', id); if (error) setErr(error.message); else await refresh(); };
  const saved = aiIdeas.filter((i) => i.status === 'saved');
  const upcoming = calendar.filter((c) => c.status === 'scheduled' && c.scheduled_date >= key(new Date())).slice(0, 8);

  return (
    <div className="space-y-6">
      <PageHeader icon={CalIcon} kicker="Editorial planning" title="Content calendar" subtitle="Plan what gets published when. Entries created from the writers appear here automatically." />
      <ErrorBanner message={err} onClose={() => setErr(null)} />
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
        <Card className="xl:col-span-3 p-4">
          <div className="flex items-center justify-between mb-3">
            <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="p-1.5 rounded hover:bg-slate-100"><ChevronLeft className="w-4 h-4" /></button>
            <h3 className="text-sm font-bold text-slate-800">{month.toLocaleString('default', { month: 'long', year: 'numeric' })}</h3>
            <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="p-1.5 rounded hover:bg-slate-100"><ChevronRight className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-7 text-[10px] font-semibold text-slate-400 uppercase mb-1">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="px-1">{d}</div>)}</div>
          <div className="grid grid-cols-7 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden">
            {cells.map((d) => {
              const entries = calendar.filter((c) => c.scheduled_date === key(d));
              return (
                <div key={key(d)} className={`min-h-[92px] p-1 ${d.getMonth() === month.getMonth() ? 'bg-white' : 'bg-slate-50'}`}>
                  <div className={`text-[10px] mb-1 ${key(d) === key(new Date()) ? 'font-bold text-blue-600' : 'text-slate-400'}`}>{d.getDate()}</div>
                  <div className="space-y-1">{entries.map((c) => (
                    <div key={c.id} className={`group text-[10px] rounded px-1 py-0.5 truncate ${COLORS[c.platform]} ${c.status === 'published' ? 'opacity-60 line-through' : ''}`} title={`${c.title} (${c.platform})`}>
                      {c.title}
                      {canEdit && <span className="hidden group-hover:inline-flex gap-1 ml-1 align-middle">
                        {c.status !== 'published' && <button onClick={() => update(c.id, { status: 'published' })} title="Mark published"><Check className="w-3 h-3" /></button>}
                        <button onClick={() => del(c.id)} title="Delete"><Trash2 className="w-3 h-3" /></button></span>}
                    </div>))}</div>
                </div>
              );
            })}
          </div>
        </Card>
        <div className="space-y-4">
          <Card className="p-4">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">Add entry</h3>
            <form onSubmit={add} className="space-y-2">
              <input required className={inputCls} placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <select className={inputCls} value={form.platform} onChange={(e) => setForm({ ...form, platform: e.target.value })}>{['blog', 'linkedin', 'facebook', 'instagram', 'website'].map((p) => <option key={p}>{p}</option>)}</select>
              <div className="flex gap-2"><input type="date" required className={inputCls} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /><input type="time" className={inputCls} value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></div>
              <input className={inputCls} placeholder="Notes (optional)" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              <button disabled={!canEdit} className={`${btnPrimary} w-full`}><Plus className="w-3.5 h-3.5" />Add to calendar</button>
            </form>
          </Card>
          <Card className="p-4">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">Upcoming</h3>
            {upcoming.length ? <ul className="space-y-1.5 text-xs">{upcoming.map((c) => <li key={c.id} className="flex justify-between gap-2"><span className="truncate">{c.title}</span><span className="text-slate-400 shrink-0">{c.scheduled_date.slice(5)}</span></li>)}</ul> : <p className="text-xs text-slate-400">Nothing scheduled.</p>}
          </Card>
          {saved.length > 0 && <Card className="p-4">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">Saved ideas</h3>
            <ul className="space-y-1.5 text-xs">{saved.slice(0, 6).map((i) => <li key={i.id}><button onClick={() => setForm({ ...form, title: i.title, platform: i.platform })} className="text-left text-slate-700 hover:text-blue-600">{i.title}</button></li>)}</ul>
          </Card>}
        </div>
      </div>
    </div>
  );
};
