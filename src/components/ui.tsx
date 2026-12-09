import React from 'react';
import { AlertTriangle, Loader2, Inbox } from 'lucide-react';
import { Link } from 'react-router-dom';

export const PageHeader: React.FC<{ icon: React.ElementType; kicker: string; title: string; subtitle?: string; color?: string; actions?: React.ReactNode }> = ({ icon: Icon, kicker, title, subtitle, color = 'text-blue-600', actions }) => (
  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
    <div>
      <div className={`flex items-center space-x-2 ${color} text-xs font-bold uppercase tracking-wider mb-1`}>
        <Icon className="w-4 h-4" />
        <span>{kicker}</span>
      </div>
      <h1 className="text-xl font-bold text-slate-900">{title}</h1>
      {subtitle && <p className="text-xs text-slate-500 max-w-3xl">{subtitle}</p>}
    </div>
    {actions && <div className="flex items-center gap-2">{actions}</div>}
  </div>
);

export const Spinner: React.FC<{ label?: string }> = ({ label }) => (
  <div className="flex items-center justify-center gap-2 text-slate-500 text-xs py-10">
    <Loader2 className="w-4 h-4 animate-spin" />
    <span>{label || 'Loading…'}</span>
  </div>
);

export const ErrorBanner: React.FC<{ message: string | null; onClose?: () => void }> = ({ message, onClose }) =>
  message ? (
    <div className="flex items-start gap-2 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-lg p-3">
      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
      <div className="flex-1 break-words">{message}</div>
      {onClose && <button onClick={onClose} className="text-rose-400 hover:text-rose-700">✕</button>}
    </div>
  ) : null;

export const Notice: React.FC<{ message: string | null; tone?: 'success' | 'info' }> = ({ message, tone = 'success' }) =>
  message ? (
    <div className={`text-xs rounded-lg p-3 border ${tone === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-blue-50 border-blue-200 text-blue-800'}`}>{message}</div>
  ) : null;

export const EmptyState: React.FC<{ title: string; body: string; cta?: { to: string; label: string }; icon?: React.ElementType }> = ({ title, body, cta, icon: Icon = Inbox }) => (
  <div className="bg-white border border-dashed border-slate-300 rounded-xl p-10 text-center">
    <Icon className="w-9 h-9 stroke-1 text-slate-300 mx-auto mb-2" />
    <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
    <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">{body}</p>
    {cta && (
      <Link to={cta.to} className="inline-block mt-4 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-4 py-2 rounded-lg transition">
        {cta.label}
      </Link>
    )}
  </div>
);

export const Card: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => (
  <div className={`bg-white rounded-xl border border-slate-200 shadow-sm ${className}`}>{children}</div>
);

export const inputCls = 'w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 focus:bg-white';
export const btnPrimary = 'bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold px-4 py-2 rounded-lg inline-flex items-center justify-center gap-2 transition shadow-sm';
export const btnGhost = 'bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 text-xs font-semibold px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition';

export const fmt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toLocaleString());
export const pctChange = (cur: number, prev: number): number | null => (prev > 0 ? ((cur - prev) / prev) * 100 : null);

export const Delta: React.FC<{ value: number | null }> = ({ value }) =>
  value === null ? (
    <span className="text-slate-400 text-xs">no prior period</span>
  ) : (
    <span className={`text-xs font-semibold ${value >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
      {value >= 0 ? '▲' : '▼'} {Math.abs(value).toFixed(1)}% vs prior 30d
    </span>
  );

export function downloadCsv(filename: string, rows: (string | number | null)[][]) {
  const esc = (v: string | number | null) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob([rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
