import React, { useEffect, useState } from 'react';
import { Users, Settings, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { PageHeader, Card, ErrorBanner, Notice, inputCls, btnPrimary, Spinner } from '../components/ui';
import type { Member, BrandContext } from '../types';

export const TeamPage: React.FC = () => {
  const { currentWorkspace, isAdmin } = useApp();
  const { user } = useAuth();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('editor');
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const load = async () => {
    const { data, error } = await supabase.rpc('workspace_member_list', { ws: currentWorkspace!.id });
    if (error) setErr(error.message); else setMembers(data as Member[]);
  };
  useEffect(() => { load(); }, [currentWorkspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setOk(null);
    const { error } = await supabase.rpc('add_member_by_email', { ws: currentWorkspace!.id, member_email: email, member_role: role });
    if (error) setErr(error.message); else { setOk(`${email} added as ${role}.`); setEmail(''); load(); }
  };
  const remove = async (uid: string) => { if (!confirm('Remove this member?')) return; const { error } = await supabase.from('workspace_members').delete().eq('workspace_id', currentWorkspace!.id).eq('user_id', uid); if (error) setErr(error.message); else load(); };

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader icon={Users} kicker="Management" title="Team" subtitle="People with access to this workspace. Viewers read only, editors create and edit content, admins also manage integrations and publishing." />
      <ErrorBanner message={err} onClose={() => setErr(null)} /><Notice message={ok} />
      {isAdmin && (
        <Card className="p-5"><h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">Add a teammate</h3>
          <form onSubmit={add} className="flex gap-2"><input required type="email" className={inputCls} placeholder="teammate@company.com (must already have an account)" value={email} onChange={(e) => setEmail(e.target.value)} />
            <select className={`${inputCls} !w-auto`} value={role} onChange={(e) => setRole(e.target.value)}><option value="admin">admin</option><option value="editor">editor</option><option value="viewer">viewer</option></select><button className={btnPrimary}>Add</button></form></Card>
      )}
      <Card className="overflow-hidden">{!members ? <Spinner /> : (
        <table className="w-full text-xs text-left"><thead className="bg-slate-50 text-slate-500 uppercase text-[10px] border-b border-slate-200"><tr><th className="px-4 py-3">Member</th><th className="px-3 py-3">Role</th><th className="px-3 py-3">Joined</th><th /></tr></thead>
          <tbody className="divide-y divide-slate-100">{members.map((m) => (
            <tr key={m.user_id}><td className="px-4 py-3"><div className="font-semibold text-slate-900">{m.full_name || m.email}{m.user_id === user?.id && <span className="text-slate-400 font-normal"> (you)</span>}</div><div className="text-[11px] text-slate-400">{m.email}</div></td>
              <td className="px-3 py-3 capitalize">{m.role}</td><td className="px-3 py-3 text-slate-400">{new Date(m.joined_at).toLocaleDateString()}</td>
              <td className="px-3 py-3 text-right">{isAdmin && m.role !== 'owner' && <button onClick={() => remove(m.user_id)} className="text-slate-300 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>}</td></tr>))}</tbody></table>)}</Card>
    </div>
  );
};

const emptyBrand: BrandContext = { company: '', voice: '', audience: '', goals: '', offerings: '' };

export const SettingsPage: React.FC = () => {
  const { currentWorkspace, isAdmin, refresh } = useApp();
  const [name, setName] = useState(currentWorkspace?.name || '');
  const [brand, setBrand] = useState<BrandContext>({ ...emptyBrand, ...(currentWorkspace?.settings?.brand || {}) });
  const [currency, setCurrency] = useState(currentWorkspace?.settings?.default_currency || 'USD');
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  useEffect(() => { setName(currentWorkspace?.name || ''); setBrand({ ...emptyBrand, ...(currentWorkspace?.settings?.brand || {}) }); }, [currentWorkspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setOk(null);
    const { error } = await supabase.from('workspaces').update({ name, settings: { ...currentWorkspace!.settings, brand, default_currency: currency }, updated_at: new Date().toISOString() }).eq('id', currentWorkspace!.id);
    if (error) setErr(error.message); else { setOk('Saved. AI generation will use this brand profile.'); await refresh(); }
  };
  const field = (k: keyof BrandContext, label: string, ph: string, rows = 2) => (
    <div><label className="font-semibold text-slate-700 block mb-1 text-xs">{label}</label><textarea rows={rows} disabled={!isAdmin} className={inputCls} placeholder={ph} value={brand[k]} onChange={(e) => setBrand({ ...brand, [k]: e.target.value })} /></div>
  );
  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader icon={Settings} kicker="Management" title="Workspace settings & brand profile" subtitle="The brand profile is given to the AI for every article, social post and recommendation — the more specific it is, the better the output." />
      <ErrorBanner message={err} onClose={() => setErr(null)} /><Notice message={ok} />
      <Card className="p-5"><form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 gap-3"><div><label className="font-semibold text-slate-700 block mb-1 text-xs">Workspace name</label><input disabled={!isAdmin} required className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><label className="font-semibold text-slate-700 block mb-1 text-xs">Currency symbol code</label><select disabled={!isAdmin} className={inputCls} value={currency} onChange={(e) => setCurrency(e.target.value)}>{['USD', 'EUR', 'GBP', 'SEK', 'PKR', 'AED', 'INR'].map((c) => <option key={c}>{c}</option>)}</select></div></div>
        {field('company', 'Company / brand name', 'Absoluit')}
        {field('offerings', 'What you sell', 'Products, services, key differentiators', 3)}
        {field('audience', 'Target audience', 'Who you write for — roles, industries, pain points', 3)}
        {field('voice', 'Brand voice', 'e.g. Confident, plain-spoken, no jargon, uses concrete examples', 2)}
        {field('goals', 'Business goals', 'e.g. Book demos from SMB owners; rank for “cloud bookkeeping”', 2)}
        <button disabled={!isAdmin} className={btnPrimary}>Save settings</button>
        {!isAdmin && <p className="text-[11px] text-slate-400">Only owners/admins can change settings.</p>}
      </form></Card>
    </div>
  );
};
