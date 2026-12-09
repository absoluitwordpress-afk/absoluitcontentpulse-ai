import React, { useState } from 'react';
import { ExternalLink, RefreshCw, LogOut, Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';

export const Navbar: React.FC = () => {
  const { activeWebsite, websites, setActiveWebsite, refresh, role } = useApp();
  const { user, signOut } = useAuth();
  const [spin, setSpin] = useState(false);
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const name = (user?.user_metadata?.full_name as string) || user?.email || '';
  const initials = name.split(/[\s@]+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join('') || 'U';

  return (
    <>
    {import.meta.env.VITE_DEMO === 'true' && <div className="bg-amber-100 text-amber-900 text-[11px] font-semibold text-center py-1">DEMO with sample data. Crawl, AI and integrations are simulated here; the deployed app uses your real data.</div>}
    <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between shadow-sm">
      <div className="flex items-center space-x-3 min-w-0">
        {activeWebsite ? (
          <>
            <span className={`w-2.5 h-2.5 rounded-full ${activeWebsite.status === 'error' ? 'bg-rose-500' : activeWebsite.status === 'crawling' ? 'bg-amber-400 animate-pulse' : 'bg-emerald-500'}`} />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">Site:</span>
            {websites.length > 1 ? (
              <select value={activeWebsite.id} onChange={(e) => setActiveWebsite(e.target.value)} className="text-sm font-bold text-slate-800 bg-transparent focus:outline-none">
                {websites.map((w) => <option key={w.id} value={w.id}>{w.domain}</option>)}
              </select>
            ) : (
              <span className="text-sm font-bold text-slate-800">{activeWebsite.domain}</span>
            )}
            <a href={activeWebsite.base_url} target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-blue-600"><ExternalLink className="w-3.5 h-3.5" /></a>
          </>
        ) : (
          <span className="text-xs text-slate-500">No website added yet</span>
        )}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) navigate(`/websites?q=${encodeURIComponent(q.trim())}`); }} className="relative w-80 hidden md:block">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search crawled pages…" className="w-full bg-slate-100 text-xs text-slate-800 placeholder-slate-400 rounded-lg pl-9 pr-4 py-2 border border-transparent focus:border-blue-500 focus:bg-white focus:outline-none transition" />
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
      </form>

      <div className="flex items-center space-x-3">
        <button title="Reload data" onClick={async () => { setSpin(true); await refresh(); setSpin(false); }} className="p-2 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded-lg transition">
          <RefreshCw className={`w-4 h-4 ${spin ? 'animate-spin' : ''}`} />
        </button>
        <div className="flex items-center space-x-3 pl-3 border-l border-slate-200">
          <div className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-xs">{initials}</div>
          <div className="text-left hidden sm:block">
            <div className="text-xs font-semibold text-slate-800 leading-none max-w-[140px] truncate">{name}</div>
            <div className="text-[10px] text-slate-400 mt-0.5 capitalize">{role}</div>
          </div>
          <button title="Sign out" onClick={signOut} className="p-2 text-slate-400 hover:text-rose-600 hover:bg-slate-100 rounded-lg transition"><LogOut className="w-4 h-4" /></button>
        </div>
      </div>
    </header>
    </>
  );
};
