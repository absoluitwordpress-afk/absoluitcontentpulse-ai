import React, { useState } from 'react';
import { FileSpreadsheet, Download, FileText } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { supabase } from '../lib/supabase';
import { PageHeader, Card, ErrorBanner, btnPrimary, btnGhost, downloadCsv, fmt, EmptyState } from '../components/ui';

const iso = (d: Date) => d.toISOString().slice(0, 10);

export const ReportsPage: React.FC = () => {
  const { currentWorkspace, activeWebsite, pages, contentItems, trafficDays, searchDays, keywords, leads, canEdit } = useApp();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [past, setPast] = useState<{ id: string; name: string; created_at: string }[]>([]);
  React.useEffect(() => { if (currentWorkspace) supabase.from('reports').select('id,name,created_at').eq('workspace_id', currentWorkspace.id).order('created_at', { ascending: false }).limit(10).then((r) => setPast(r.data || [])); }, [currentWorkspace, busy]);

  if (!activeWebsite) return <div className="space-y-6"><PageHeader icon={FileSpreadsheet} kicker="Reporting" title="Reports & export" /><EmptyState title="Add a website first" body="Reports are built from your crawl, analytics and lead data." cta={{ to: '/websites', label: 'Add website' }} /></div>;

  const end = iso(new Date()); const start = iso(new Date(Date.now() - 30 * 86400000));
  const t30 = trafficDays.filter((d) => d.date >= start); const s30 = searchDays.filter((d) => d.date >= start);
  const l30 = leads.filter((l) => l.converted_at.slice(0, 10) >= start);
  const ok = pages.filter((p) => p.status_code < 400);
  const issueCount = (sev: string) => ok.reduce((s, p) => s + p.seo_issues.filter((i) => i.severity === sev).length, 0);

  const exportPDF = async () => {
    setBusy(true); setErr(null);
    try {
      const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
      const doc = new jsPDF();
      doc.setFillColor(23, 37, 84); doc.rect(0, 0, 210, 35, 'F');
      doc.setTextColor(255, 255, 255); doc.setFontSize(18); doc.text('Absoluit ContentPulse AI', 14, 17);
      doc.setFontSize(10); doc.text('Marketing intelligence & content performance report', 14, 26);
      doc.setTextColor(60, 60, 60); doc.text(`Workspace: ${currentWorkspace!.name}`, 14, 45); doc.text(`Website: ${activeWebsite.domain}`, 14, 52); doc.text(`Period: ${start} to ${end}   |   Generated: ${new Date().toLocaleString()}`, 14, 59);

      const kpi: string[][] = [['Pages analysed', String(ok.length)], ['Site SEO health', `${activeWebsite.health_score}/100`], ['Critical SEO issues', String(issueCount('critical'))], ['Warnings', String(issueCount('warning'))]];
      if (t30.length) kpi.push(['Sessions (30d, GA4)', fmt(t30.reduce((s, d) => s + d.sessions, 0))], ['Page views (30d, GA4)', fmt(t30.reduce((s, d) => s + d.views, 0))]);
      if (s30.length) kpi.push(['Organic clicks (30d, GSC)', fmt(s30.reduce((s, d) => s + d.clicks, 0))], ['Search impressions (30d, GSC)', fmt(s30.reduce((s, d) => s + d.impressions, 0))]);
      kpi.push(['Leads (30d)', String(l30.length)], ['Open pipeline value', fmt(leads.filter((l) => l.status !== 'lost').reduce((s, l) => s + l.value, 0))]);
      autoTable(doc, { startY: 66, head: [['Metric', 'Value']], body: kpi, theme: 'striped', headStyles: { fillColor: [37, 99, 235] } });

      const worst = [...ok].sort((a, b) => a.seo_score - b.seo_score).slice(0, 10);
      if (worst.length) autoTable(doc, { startY: (doc as any).lastAutoTable.finalY + 12, head: [['Pages needing attention', 'SEO', 'Top issue']], body: worst.map((p) => [p.path.slice(0, 50), `${p.seo_score}`, p.seo_issues[0]?.issue || '—']), theme: 'striped', headStyles: { fillColor: [220, 38, 38] } });

      const strike = keywords.filter((k) => k.opportunity_type === 'page_one_striking_distance').slice(0, 15);
      if (strike.length) autoTable(doc, { startY: (doc as any).lastAutoTable.finalY + 12, head: [['Striking-distance query', 'Position', 'Impressions', 'Clicks']], body: strike.map((k) => [k.query, k.average_position.toFixed(1), fmt(k.impressions), fmt(k.clicks)]), theme: 'striped', headStyles: { fillColor: [124, 58, 237] } });

      const top = contentItems.filter((c) => c.overall_score !== null).slice(0, 10);
      if (top.length) autoTable(doc, { startY: (doc as any).lastAutoTable.finalY + 12, head: [['Top content', 'Channel', 'Score', 'Views 28d', 'Leads']], body: top.map((c) => [c.title.slice(0, 55), c.platform, String(c.overall_score), fmt(c.views), String(c.leads)]), theme: 'striped', headStyles: { fillColor: [5, 150, 105] } });

      const n = doc.getNumberOfPages();
      for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(150); doc.text(`Absoluit ContentPulse AI · ${activeWebsite.domain} · page ${i}/${n}`, 14, 287); }
      doc.save(`ContentPulse_${activeWebsite.domain}_${end}.pdf`);
      await supabase.from('reports').insert({ workspace_id: currentWorkspace!.id, name: `Executive report ${end}`, report_type: 'monthly_executive', period_start: start, period_end: end, summary_data: { kpi: Object.fromEntries(kpi) } });
    } catch (e: any) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader icon={FileSpreadsheet} kicker="Reporting" title="Reports & export" subtitle="Client-ready PDF built from your real crawl, analytics, search and lead data. Sections without data are left out rather than filled with placeholders."
        actions={<button onClick={exportPDF} disabled={busy || !canEdit} className={btnPrimary}><Download className="w-4 h-4" />{busy ? 'Compiling…' : 'Export PDF report'}</button>} />
      <ErrorBanner message={err} />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          { t: 'SEO audit (all pages)', d: `${ok.length} pages · ${issueCount('critical')} critical issues`, on: () => downloadCsv(`seo-audit-${activeWebsite.domain}.csv`, [['url', 'status', 'type', 'title', 'words', 'seo_score', 'issues'], ...pages.map((p) => [p.url, p.status_code, p.page_type, p.title, p.word_count, p.seo_score, p.seo_issues.map((i) => i.issue).join(' | ')])]), off: pages.length === 0 },
          { t: 'Search queries (GSC)', d: `${keywords.length} queries`, on: () => downloadCsv(`gsc-queries-${activeWebsite.domain}.csv`, [['query', 'page', 'clicks', 'impressions', 'ctr', 'position', 'opportunity'], ...keywords.map((k) => [k.query, k.page_url, k.clicks, k.impressions, k.ctr, k.average_position, k.opportunity_type])]), off: keywords.length === 0 },
          { t: 'Leads & attribution', d: `${leads.length} leads`, on: () => downloadCsv('leads.csv', [['name', 'email', 'company', 'page', 'source', 'status', 'value', 'date'], ...leads.map((l) => [l.lead_name, l.lead_email, l.lead_company, l.page_url, l.source, l.status, l.value, l.converted_at])]), off: leads.length === 0 },
        ].map((r) => (
          <Card key={r.t} className="p-5 space-y-3"><div className="flex items-center gap-2 text-blue-600"><FileText className="w-5 h-5" /><h3 className="text-sm font-bold text-slate-900">{r.t}</h3></div><p className="text-xs text-slate-500">{r.d}</p>
            <button disabled={r.off} onClick={r.on} className={btnGhost}><Download className="w-3.5 h-3.5" />Download CSV</button></Card>
        ))}
      </div>
      {past.length > 0 && <Card className="p-5"><h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">Report history</h3><ul className="text-xs text-slate-600 space-y-1">{past.map((p) => <li key={p.id} className="flex justify-between"><span>{p.name}</span><span className="text-slate-400">{new Date(p.created_at).toLocaleString()}</span></li>)}</ul></Card>}
    </div>
  );
};
