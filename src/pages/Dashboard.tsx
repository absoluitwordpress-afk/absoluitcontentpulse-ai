import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Users, Eye, MousePointerClick, Target, Sparkles, CheckCircle2, Circle, Globe } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { useApp } from '../context/AppContext';
import { Card, Delta, fmt, pctChange } from '../components/ui';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const sumRange = <T extends { date: string }>(rows: T[], from: string, to: string, f: (r: T) => number) => rows.filter((r) => r.date >= from && r.date <= to).reduce((s, r) => s + f(r), 0);

export const Dashboard: React.FC = () => {
  const { websites, activeWebsite, pages, trafficDays, searchDays, contentItems, aiIdeas, leads, integrations, currentWorkspace } = useApp();

  const k = useMemo(() => {
    const now = new Date();
    const d30 = iso(new Date(now.getTime() - 30 * 86400000));
    const d60 = iso(new Date(now.getTime() - 60 * 86400000));
    const today = iso(now);
    const lead30 = leads.filter((l) => l.converted_at.slice(0, 10) >= d30);
    const leadPrev = leads.filter((l) => l.converted_at.slice(0, 10) >= d60 && l.converted_at.slice(0, 10) < d30);
    return {
      sessions: [sumRange(trafficDays, d30, today, (r) => r.sessions), sumRange(trafficDays, d60, d30, (r) => r.sessions)],
      views: [sumRange(trafficDays, d30, today, (r) => r.views), sumRange(trafficDays, d60, d30, (r) => r.views)],
      clicks: [sumRange(searchDays, d30, today, (r) => r.clicks), sumRange(searchDays, d60, d30, (r) => r.clicks)],
      impressions: sumRange(searchDays, d30, today, (r) => r.impressions),
      leads: [lead30.length, leadPrev.length],
      pipeline: leads.filter((l) => l.status !== 'lost').reduce((s, l) => s + l.value, 0),
    };
  }, [trafficDays, searchDays, leads]);

  const hasTraffic = trafficDays.length > 0;
  const hasSearch = searchDays.length > 0;
  const ga = integrations.find((i) => i.provider === 'google_analytics_4' && i.status === 'connected' && i.property_id);
  const gsc = integrations.find((i) => i.provider === 'google_search_console' && i.status === 'connected' && i.property_id);
  const brandDone = Boolean(currentWorkspace?.settings?.brand?.company && currentWorkspace.settings.brand.audience);

  const steps = [
    { done: websites.length > 0, label: 'Add your website', to: '/websites' },
    { done: pages.length > 0, label: 'Crawl it to build the content graph', to: '/websites' },
    { done: Boolean(ga || gsc), label: 'Connect Google Analytics / Search Console', to: '/integrations' },
    { done: brandDone, label: 'Describe your brand so AI writes in your voice', to: '/settings' },
    { done: aiIdeas.length > 0, label: 'Generate your first AI recommendations', to: '/intelligence' },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  const chart = hasTraffic ? trafficDays.slice(-60) : searchDays.slice(-60);
  const kpis = [
    { title: 'Sessions (30d)', val: hasTraffic ? fmt(k.sessions[0]) : '—', delta: hasTraffic ? pctChange(k.sessions[0], k.sessions[1]) : null, icon: Users, color: 'text-blue-600 bg-blue-50', empty: !hasTraffic && 'Connect GA4' },
    { title: 'Page views (30d)', val: hasTraffic ? fmt(k.views[0]) : '—', delta: hasTraffic ? pctChange(k.views[0], k.views[1]) : null, icon: Eye, color: 'text-indigo-600 bg-indigo-50', empty: !hasTraffic && 'Connect GA4' },
    { title: 'Organic clicks (30d)', val: hasSearch ? fmt(k.clicks[0]) : '—', delta: hasSearch ? pctChange(k.clicks[0], k.clicks[1]) : null, icon: MousePointerClick, color: 'text-violet-600 bg-violet-50', empty: !hasSearch && 'Connect Search Console' },
    { title: 'Leads (30d)', val: fmt(k.leads[0]), delta: pctChange(k.leads[0], k.leads[1]), icon: Target, color: 'text-emerald-600 bg-emerald-50', empty: leads.length === 0 && 'Add via Lead Attribution' },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 rounded-2xl p-6 text-white shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-blue-400 text-xs font-semibold uppercase tracking-wider mb-1"><Sparkles className="w-4 h-4" /><span>Executive overview</span></div>
          <h1 className="text-2xl font-bold tracking-tight">{activeWebsite ? activeWebsite.domain : currentWorkspace?.name}</h1>
          <p className="text-slate-300 text-xs mt-1 max-w-xl">
            {activeWebsite ? `${pages.length} pages analyzed · site health ${activeWebsite.health_score}/100${hasSearch ? ` · ${fmt(k.impressions)} search impressions (30d)` : ''}` : 'Add a website to get started.'}
          </p>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-400">Open pipeline value</div>
          <div className="text-xl font-extrabold text-emerald-400">{currentWorkspace?.settings?.default_currency === 'USD' || !currentWorkspace?.settings?.default_currency ? '$' : ''}{fmt(k.pipeline)}</div>
        </div>
      </div>

      {doneCount < steps.length && (
        <Card className="p-5">
          <div className="flex items-center justify-between mb-3"><h3 className="text-sm font-bold text-slate-800">Setup checklist</h3><span className="text-xs text-slate-500">{doneCount}/{steps.length} complete</span></div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {steps.map((s) => (
              <Link key={s.label} to={s.to} className={`flex items-center gap-2 text-xs rounded-lg border px-3 py-2 transition ${s.done ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 hover:border-blue-300 text-slate-700'}`}>
                {s.done ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Circle className="w-4 h-4 text-slate-300" />}{s.label}
              </Link>
            ))}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <Card key={kpi.title} className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500">{kpi.title}</p>
              <h3 className="text-2xl font-bold text-slate-800 mt-1">{kpi.val}</h3>
              <div className="mt-1">{kpi.empty ? <span className="text-xs text-slate-400">{kpi.empty}</span> : <Delta value={kpi.delta} />}</div>
            </div>
            <div className={`p-3 rounded-xl ${kpi.color}`}><kpi.icon className="w-6 h-6" /></div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 p-6">
          <h3 className="text-sm font-bold text-slate-800">{hasTraffic ? 'Traffic (Google Analytics 4)' : 'Search performance (Search Console)'}</h3>
          <p className="text-xs text-slate-500 mb-4">Last 60 days, synced from your connected property</p>
          {chart.length ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chart as any[]}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#94A3B8" tickFormatter={(d) => d.slice(5)} />
                  <YAxis tick={{ fontSize: 11 }} stroke="#94A3B8" />
                  <Tooltip /><Legend />
                  {hasTraffic ? (<>
                    <Area type="monotone" dataKey="views" name="Page views" stroke="#2563EB" fill="#2563EB22" strokeWidth={2} />
                    <Area type="monotone" dataKey="sessions" name="Sessions" stroke="#6366F1" fill="#6366F122" strokeWidth={2} />
                  </>) : (<>
                    <Area type="monotone" dataKey="impressions" name="Impressions" stroke="#6366F1" fill="#6366F122" strokeWidth={2} />
                    <Area type="monotone" dataKey="clicks" name="Clicks" stroke="#2563EB" fill="#2563EB22" strokeWidth={2} />
                  </>)}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex flex-col items-center justify-center text-center text-xs text-slate-500 gap-2">
              <Globe className="w-8 h-8 stroke-1 text-slate-300" />
              <p>No analytics data yet.</p>
              <Link to="/integrations" className="text-blue-600 font-semibold hover:underline">Connect Google Analytics 4 & Search Console →</Link>
            </div>
          )}
        </Card>

        <Card className="p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2"><h3 className="text-sm font-bold text-slate-800">Top content</h3><span className="text-xs bg-blue-50 text-blue-700 font-semibold px-2 py-0.5 rounded">Scored</span></div>
            <p className="text-xs text-slate-500 mb-4">SEO from crawl; traffic, engagement and conversion from GA4 (percentile within your content).</p>
            <div className="space-y-3">
              {contentItems.filter((c) => c.overall_score !== null).slice(0, 4).map((item) => (
                <div key={item.id} className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-slate-800 line-clamp-1">{item.title}</span><span className="text-xs font-bold text-blue-600 bg-blue-100 px-1.5 py-0.5 rounded">{item.overall_score}</span></div>
                  <div className="mt-1 text-[11px] text-slate-500 flex justify-between"><span>Views 28d: {fmt(item.views)}</span><span>Leads: {item.leads}</span></div>
                </div>
              ))}
              {contentItems.filter((c) => c.overall_score !== null).length === 0 && <p className="text-xs text-slate-400">Crawl your site (blog pages are picked up automatically) or import from WordPress.</p>}
            </div>
          </div>
          <Link to="/content" className="mt-4 pt-4 border-t border-slate-100 text-xs text-blue-600 font-semibold hover:underline">View all content →</Link>
        </Card>
      </div>

      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <div><div className="flex items-center gap-2"><Sparkles className="w-4 h-4 text-violet-600" /><h3 className="text-sm font-bold text-slate-800">Recommended next</h3></div><p className="text-xs text-slate-500">Generated from your crawl and search data</p></div>
          <Link to="/intelligence" className="text-xs font-semibold text-blue-600 hover:underline">Open recommendations →</Link>
        </div>
        {aiIdeas.filter((i) => i.status === 'pending' || i.status === 'saved').length === 0 ? (
          <p className="text-xs text-slate-500">No recommendations yet. {pages.length ? <Link to="/intelligence" className="text-blue-600 font-semibold">Generate them now →</Link> : 'Crawl your website first.'}</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {aiIdeas.filter((i) => i.status === 'pending' || i.status === 'saved').slice(0, 3).map((idea) => (
              <div key={idea.id} className="p-4 rounded-xl border border-violet-100 bg-violet-50/30 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2"><span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-violet-100 text-violet-800">{idea.platform}</span><span className="text-xs font-bold text-violet-600">{Math.round(idea.confidence_score * 100)}%</span></div>
                  <h4 className="text-xs font-bold text-slate-900 leading-snug">{idea.title}</h4>
                  <p className="text-[11px] text-slate-600 mt-2 line-clamp-3">{idea.reasoning}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};
