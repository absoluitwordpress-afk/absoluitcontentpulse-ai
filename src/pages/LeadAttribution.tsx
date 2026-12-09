import React, { useMemo, useRef, useState } from 'react';
import { Target, Plus, Upload, Trash2, Copy } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { supabase } from '../lib/supabase';
import { PageHeader, Card, EmptyState, ErrorBanner, Notice, inputCls, btnPrimary, btnGhost, fmt } from '../components/ui';

function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

export const LeadAttribution: React.FC = () => {
  const { leads, currentWorkspace, canEdit, refresh } = useApp();
  const [f, setF] = useState({ lead_name: '', lead_email: '', lead_company: '', page_url: '', source: '', value: '', status: 'lead' });
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const key = currentWorkspace?.settings?.lead_webhook_key;
  const hook = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/lead-webhook?key=${key}`;
  const total = leads.filter((l) => l.status !== 'lost').reduce((s, l) => s + l.value, 0);

  const bySource = useMemo(() => { const m = new Map<string, { n: number; v: number }>(); leads.forEach((l) => { const k = l.source || 'unknown'; const a = m.get(k) || { n: 0, v: 0 }; a.n++; a.v += l.value; m.set(k, a); }); return [...m.entries()].sort((a, b) => b[1].n - a[1].n); }, [leads]);
  const byPage = useMemo(() => { const m = new Map<string, number>(); leads.forEach((l) => l.page_url && m.set(l.page_url, (m.get(l.page_url) || 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6); }, [leads]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    const { error } = await supabase.from('conversions').insert({ workspace_id: currentWorkspace!.id, ...f, value: Number(f.value) || 0, page_url: f.page_url || null, source: f.source || null });
    if (error) setErr(error.message); else { setF({ lead_name: '', lead_email: '', lead_company: '', page_url: '', source: '', value: '', status: 'lead' }); await refresh(); }
  };
  const importCsv = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const fl = ev.target.files?.[0]; if (!fl) return; setErr(null); setOk(null);
    const rows = parseCsv(await fl.text()); const head = rows[0].map((h) => h.trim().toLowerCase());
    const idx = (n: string[]) => head.findIndex((h) => n.includes(h));
    const [iN, iE, iC, iP, iS, iV, iT, iD] = [idx(['name', 'lead_name']), idx(['email', 'lead_email']), idx(['company', 'lead_company']), idx(['page', 'page_url', 'url']), idx(['source', 'channel']), idx(['value', 'amount']), idx(['status']), idx(['date', 'converted_at'])];
    if (iN < 0 && iE < 0) { setErr('CSV needs a header row with at least a "name" or "email" column. Optional: company, page_url, source, value, status, date.'); return; }
    const recs = rows.slice(1).map((r) => ({
      workspace_id: currentWorkspace!.id, lead_name: iN >= 0 ? r[iN]?.trim() || null : null, lead_email: iE >= 0 ? r[iE]?.trim() || null : null, lead_company: iC >= 0 ? r[iC]?.trim() || null : null,
      page_url: iP >= 0 ? r[iP]?.trim() || null : null, source: iS >= 0 ? r[iS]?.trim() || null : 'csv', value: iV >= 0 ? Number(String(r[iV]).replace(/[^0-9.]/g, '')) || 0 : 0,
      status: iT >= 0 && ['lead', 'qualified', 'customer', 'lost'].includes(r[iT]?.trim().toLowerCase()) ? r[iT].trim().toLowerCase() : 'lead',
      ...(iD >= 0 && r[iD] && !isNaN(Date.parse(r[iD])) ? { converted_at: new Date(r[iD]).toISOString() } : {}),
    }));
    const { error } = await supabase.from('conversions').insert(recs);
    if (error) setErr(error.message); else { setOk(`Imported ${recs.length} leads.`); await refresh(); }
    ev.target.value = '';
  };
  const setStatus = async (id: string, status: string) => { await supabase.from('conversions').update({ status }).eq('id', id); await refresh(); };
  const del = async (id: string) => { await supabase.from('conversions').delete().eq('id', id); await refresh(); };

  return (
    <div className="space-y-6">
      <PageHeader icon={Target} color="text-emerald-600" kicker="Conversion & lead intelligence" title="Lead attribution" subtitle="See which pages and channels produce leads. Leads arrive through the website webhook, CSV import, or manual entry."
        actions={<div className="bg-emerald-50 border border-emerald-200 px-4 py-2 rounded-xl text-right"><div className="text-[10px] text-emerald-700 font-bold uppercase">Open pipeline value</div><div className="text-xl font-extrabold text-emerald-800">{fmt(total)}</div></div>} />
      <ErrorBanner message={err} onClose={() => setErr(null)} /><Notice message={ok} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="p-5 space-y-3 lg:col-span-2">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Capture leads automatically</h3>
          <p className="text-xs text-slate-500">POST JSON from your website form, Zapier, or CRM to this URL (keep it secret). Fields: name, email, company, page_url, source, campaign, value, status.</p>
          <div className="flex gap-2"><input readOnly className={`${inputCls} font-mono`} value={hook} /><button className={btnGhost} onClick={() => navigator.clipboard.writeText(hook)}><Copy className="w-3.5 h-3.5" />Copy</button></div>
          <pre className="bg-slate-900 text-slate-100 text-[11px] rounded-lg p-3 overflow-x-auto">{`fetch("${hook.replace(/key=.*/, 'key=…')}", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify({ name, email, page_url: location.href, source: "website form" })\n})`}</pre>
        </Card>
        <Card className="p-5 space-y-2">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">By channel</h3>
          {bySource.length ? bySource.map(([s, a]) => <div key={s} className="flex justify-between text-xs"><span className="text-slate-700">{s}</span><span className="font-mono text-slate-500">{a.n} · {fmt(a.v)}</span></div>) : <p className="text-xs text-slate-400">No data yet.</p>}
          {byPage.length > 0 && <><h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider pt-3">Top converting pages</h3>{byPage.map(([p, n]) => <div key={p} className="flex justify-between text-xs gap-2"><span className="truncate text-slate-700">{p.replace(/^https?:\/\/[^/]+/, '') || '/'}</span><span className="font-mono text-slate-500">{n}</span></div>)}</>}
        </Card>
      </div>

      <Card className="p-5">
        <div className="flex items-center justify-between mb-3"><h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">Add a lead</h3>
          <><input ref={file} type="file" accept=".csv" className="hidden" onChange={importCsv} /><button disabled={!canEdit} onClick={() => file.current?.click()} className={btnGhost}><Upload className="w-3.5 h-3.5" />Import CSV</button></></div>
        <form onSubmit={add} className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <input className={inputCls} placeholder="Name" value={f.lead_name} onChange={(e) => setF({ ...f, lead_name: e.target.value })} required />
          <input className={inputCls} type="email" placeholder="Email" value={f.lead_email} onChange={(e) => setF({ ...f, lead_email: e.target.value })} />
          <input className={inputCls} placeholder="Company" value={f.lead_company} onChange={(e) => setF({ ...f, lead_company: e.target.value })} />
          <input className={inputCls} placeholder="Page URL that converted" value={f.page_url} onChange={(e) => setF({ ...f, page_url: e.target.value })} />
          <input className={inputCls} placeholder="Source (organic, linkedin…)" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} />
          <input className={inputCls} type="number" min="0" placeholder="Value" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
          <select className={inputCls} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{['lead', 'qualified', 'customer', 'lost'].map((s) => <option key={s}>{s}</option>)}</select>
          <button disabled={!canEdit} className={btnPrimary}><Plus className="w-3.5 h-3.5" />Add</button>
        </form>
      </Card>

      {leads.length === 0 ? <EmptyState title="No leads recorded yet" body="Use the webhook above, import a CSV, or add one manually." /> : (
        <Card className="overflow-hidden"><div className="overflow-x-auto"><table className="w-full text-left text-xs text-slate-600">
          <thead className="bg-slate-50 text-slate-500 font-semibold uppercase text-[10px] border-b border-slate-200"><tr><th className="px-4 py-3">Lead</th><th className="px-3 py-3">Page</th><th className="px-3 py-3">Channel</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">Value</th><th className="px-3 py-3 text-right">Date</th><th /></tr></thead>
          <tbody className="divide-y divide-slate-100">{leads.map((l) => (
            <tr key={l.id} className="hover:bg-slate-50"><td className="px-4 py-3"><div className="font-semibold text-slate-900">{l.lead_name || '—'}</div><div className="text-[11px] text-slate-400">{[l.lead_company, l.lead_email].filter(Boolean).join(' • ')}</div></td>
              <td className="px-3 py-3 font-mono text-[11px] text-slate-500 max-w-xs truncate">{l.page_url?.replace(/^https?:\/\/[^/]+/, '') || '—'}</td><td className="px-3 py-3">{l.source || '—'}{l.campaign_name ? ` / ${l.campaign_name}` : ''}</td>
              <td className="px-3 py-3"><select disabled={!canEdit} value={l.status} onChange={(e) => setStatus(l.id, e.target.value)} className="text-[10px] font-bold uppercase bg-slate-100 rounded px-1.5 py-0.5">{['lead', 'qualified', 'customer', 'lost'].map((s) => <option key={s}>{s}</option>)}</select></td>
              <td className="px-3 py-3 text-right font-mono font-bold text-slate-900">{fmt(l.value)}</td><td className="px-3 py-3 text-right text-slate-400 text-[11px]">{new Date(l.converted_at).toLocaleDateString()}</td>
              <td className="px-2 py-3">{canEdit && <button onClick={() => del(l.id)} className="text-slate-300 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>}</td></tr>))}</tbody></table></div></Card>
      )}
    </div>
  );
};
