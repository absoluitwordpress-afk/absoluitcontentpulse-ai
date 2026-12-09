import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard, Globe, FileText, Search, Sparkles, PenTool, Target, Calendar, FileSpreadsheet,
  Users, Settings, Building2, CheckCircle2, Radio, Plus,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { inputCls } from './ui';

const navSections = [
  { title: 'CORE PLATFORM', items: [
    { name: 'Executive Dashboard', path: '/dashboard', icon: LayoutDashboard },
    { name: 'Website Analyzer', path: '/websites', icon: Globe },
    { name: 'Blog & Content Hub', path: '/content', icon: FileText },
    { name: 'SEO Opportunities', path: '/seo', icon: Search },
  ] },
  { title: 'AI ENGINE & STUDIO', items: [
    { name: 'AI Recommendations', path: '/intelligence', icon: Sparkles, badge: 'AI' },
    { name: 'AI Blog Writer', path: '/content-studio/blog', icon: PenTool },
    { name: 'Social Media Writer', path: '/content-studio/social', icon: Radio },
    { name: 'Content Calendar', path: '/calendar', icon: Calendar },
  ] },
  { title: 'MARKET & REVENUE', items: [
    { name: 'Competitor Research', path: '/competitors', icon: Target },
    { name: 'Lead Attribution', path: '/leads', icon: CheckCircle2 },
    { name: 'Reports & Export', path: '/reports', icon: FileSpreadsheet },
  ] },
  { title: 'MANAGEMENT', items: [
    { name: 'Integrations Hub', path: '/integrations', icon: Radio },
    { name: 'Team', path: '/team', icon: Users },
    { name: 'Settings', path: '/settings', icon: Settings },
  ] },
];

export const Sidebar: React.FC = () => {
  const { currentWorkspace, workspaces, setWorkspace, createWorkspace, activeWebsite } = useApp();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<'business' | 'agency' | 'individual'>('business');
  const [err, setErr] = useState<string | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await createWorkspace(name.trim(), type); setAdding(false); setName(''); setErr(null); }
    catch (x: any) { setErr(x.message); }
  };

  return (
    <aside className="w-64 bg-slate-900 text-slate-300 flex flex-col h-screen border-r border-slate-800 select-none shrink-0">
      <div className="p-4 border-b border-slate-800 flex items-center space-x-3 bg-slate-950/60">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-violet-500 flex items-center justify-center text-white shadow-lg shadow-blue-500/20">
          <Sparkles className="w-5 h-5" />
        </div>
        <div>
          <div className="font-bold text-white text-base tracking-tight leading-none">Absoluit</div>
          <div className="text-[11px] text-blue-400 font-medium tracking-wide">ContentPulse AI</div>
        </div>
      </div>

      <div className="p-3 border-b border-slate-800 bg-slate-900/50 space-y-2">
        <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider flex items-center justify-between">
          <span>Workspace</span>
          <span className="text-violet-400 font-mono text-[9px] uppercase">{currentWorkspace?.type}</span>
        </label>
        <div className="relative">
          <select value={currentWorkspace?.id || ''} onChange={(e) => setWorkspace(e.target.value)} className="w-full bg-slate-800 text-xs text-white rounded-lg px-2.5 py-2 border border-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer appearance-none">
            {workspaces.map((ws) => <option key={ws.id} value={ws.id}>{ws.name}</option>)}
          </select>
          <Building2 className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-2.5 pointer-events-none" />
        </div>
        {adding ? (
          <form onSubmit={add} className="space-y-1.5">
            <input className={`${inputCls} !bg-slate-800 !border-slate-700 !text-white`} placeholder="Workspace / client name" value={name} onChange={(e) => setName(e.target.value)} required />
            <select className={`${inputCls} !bg-slate-800 !border-slate-700 !text-white`} value={type} onChange={(e) => setType(e.target.value as any)}>
              <option value="business">Business</option><option value="agency">Agency</option><option value="individual">Individual</option>
            </select>
            {err && <div className="text-[10px] text-rose-400">{err}</div>}
            <div className="flex gap-2">
              <button className="flex-1 bg-blue-600 text-white text-[11px] font-semibold rounded py-1.5">Create</button>
              <button type="button" onClick={() => setAdding(false)} className="text-[11px] text-slate-400">Cancel</button>
            </div>
          </form>
        ) : (
          <button onClick={() => setAdding(true)} className="flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300"><Plus className="w-3 h-3" /> New workspace</button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6 custom-scrollbar">
        {navSections.map((section) => (
          <div key={section.title} className="space-y-1">
            <div className="text-[10px] font-semibold text-slate-400 px-3 tracking-wider uppercase mb-1">{section.title}</div>
            {section.items.map((item) => (
              <NavLink key={item.path} to={item.path} className={({ isActive }) => `flex items-center justify-between px-3 py-2 text-xs font-medium rounded-lg transition-all ${isActive ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/20' : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'}`}>
                <div className="flex items-center space-x-2.5"><item.icon className="w-4 h-4" /><span>{item.name}</span></div>
                {'badge' in item && item.badge && <span className="bg-gradient-to-r from-violet-500 to-indigo-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full uppercase">{item.badge}</span>}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-slate-800 bg-slate-950/80 text-[10px] text-slate-400">
        Connected domain: <span className="text-white font-mono">{activeWebsite?.domain || 'none yet'}</span>
      </div>
    </aside>
  );
};
