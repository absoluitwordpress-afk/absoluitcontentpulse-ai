import React, { useEffect, useRef, useState } from 'react';
import { Radio, RefreshCw, Unplug, CheckCircle2, Copy } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { callFn } from '../lib/supabase';
import { PageHeader, Card, ErrorBanner, Notice, inputCls, btnPrimary, btnGhost, Spinner } from '../components/ui';

type Props = { ga4: { id: string; name: string; account: string }[]; gsc: { id: string; name: string; level: string }[] };

const Row: React.FC<{ title: string; status: string | null; detail?: string | null; synced?: string | null; children: React.ReactNode }> = ({ title, status, detail, synced, children }) => (
  <Card className={`p-5 flex flex-col justify-between gap-4 ${status ? 'border-emerald-200' : ''}`}>
    <div>
      <div className="flex items-center justify-between mb-2"><div className="flex items-center gap-2"><span className={`w-2.5 h-2.5 rounded-full ${status ? 'bg-emerald-500' : 'bg-slate-300'}`} /><h3 className="text-sm font-bold text-slate-800">{title}</h3></div>
        <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase ${status ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>{status ? 'connected' : 'not connected'}</span></div>
      {detail && <div className="text-xs text-slate-600 truncate">Property: <b className="text-slate-800">{detail}</b></div>}
      {synced && <div className="text-[11px] text-slate-400 mt-1">Last synced {new Date(synced).toLocaleString()}</div>}
    </div>
    <div className="flex flex-wrap gap-2">{children}</div>
  </Card>
);


export const IntegrationsHub: React.FC = () => {
  const { integrations, currentWorkspace, activeWebsite, websites, isAdmin, refresh } = useApp();
  const loc = useLocation();
  const nav = useNavigate();
  const redirect = `${window.location.origin}/integrations/callback`;
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [props, setProps] = useState<Props | null>(null);
  const [pick, setPick] = useState({ ga4: '', gsc: '', website: '' });
  const [wp, setWp] = useState({ site_url: '', username: '', app_password: '' });
  const handled = useRef(false);

  const google = integrations.filter((i) => i.provider.startsWith('google') && i.status === 'connected');
  const find = (p: string) => integrations.find((i) => i.provider === p && i.status === 'connected');
  const ga = find('google_analytics_4'), gsc = find('google_search_console'), wpInt = find('wordpress'), li = find('linkedin'), fb = find('facebook'), ig = find('instagram');
  const wsId = currentWorkspace!.id;

  useEffect(() => { setPick((p) => ({ ...p, website: p.website || activeWebsite?.id || '' })); }, [activeWebsite?.id]);

  // OAuth return handler
  useEffect(() => {
    if (!loc.pathname.endsWith('/callback') || handled.current) return;
    handled.current = true;
    const sp = new URLSearchParams(loc.search);
    const code = sp.get('code'), state = sp.get('state'), e = sp.get('error_description') || sp.get('error');
    if (e) { setErr(`Authorization was not completed: ${e}`); nav('/integrations', { replace: true }); return; }
    if (!code || !state) { nav('/integrations', { replace: true }); return; }
    (async () => {
      setBusy('callback');
      try {
        const payload = JSON.parse(atob(state.split('.')[0]));
        if (payload.p === 'linkedin' || payload.p === 'meta') {
          await callFn('social-oauth', { action: 'callback', code, state, redirect_uri: redirect });
          setOk(payload.p === 'linkedin' ? 'LinkedIn connected.' : 'Facebook/Instagram connected.');
        } else {
          const r = await callFn('google', { action: 'callback', code, state, redirect_uri: redirect });
          setProps(r.properties); setOk(`Google connected as ${r.email}. Now choose which Analytics property and Search Console site to use.`);
        }
        await refresh();
      } catch (x: any) { setErr(x.message); }
      setBusy(null);
      nav('/integrations', { replace: true });
    })();
  }, [loc.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (label: string, fn: () => Promise<string | void>) => {
    setBusy(label); setErr(null); setOk(null);
    try { const m = await fn(); if (m) setOk(m); await refresh(); } catch (x: any) { setErr(x.message); }
    setBusy(null);
  };
  const oauth = (fn: string, body: Record<string, unknown>) => run('oauth', async () => { const r = await callFn(fn, { action: 'auth_url', workspace_id: wsId, redirect_uri: redirect, ...body }); window.location.href = r.url; });

  const loadProps = () => run('props', async () => { const r = await callFn('google', { action: 'list_properties', workspace_id: wsId }); setProps(r.properties); });
  const saveProps = () => run('save', async () => {
    if (!pick.website) throw new Error('Choose which website these properties belong to.');
    if (pick.ga4) { const p = props!.ga4.find((x) => x.id === pick.ga4)!; await callFn('google', { action: 'select_property', workspace_id: wsId, provider: 'google_analytics_4', property_id: p.id, property_name: `${p.name} (${p.account})`, website_id: pick.website }); }
    if (pick.gsc) await callFn('google', { action: 'select_property', workspace_id: wsId, provider: 'google_search_console', property_id: pick.gsc, property_name: pick.gsc, website_id: pick.website });
    const r = await callFn('google', { action: 'sync', workspace_id: wsId, website_id: pick.website });
    const errs = Object.entries(r.result as Record<string, { records?: number; error?: string }>).filter(([, v]) => v.error);
    if (errs.length) throw new Error(errs.map(([k, v]) => `${k}: ${v.error}`).join(' | '));
    setProps(null);
    return 'Properties saved and first sync completed. Your dashboard now shows real data.';
  });
  const sync = () => run('sync', async () => {
    const r = await callFn('google', { action: 'sync', workspace_id: wsId, website_id: activeWebsite?.id });
    const entries = Object.entries(r.result as Record<string, { records?: number; error?: string }>);
    const errs = entries.filter(([, v]) => v.error);
    if (errs.length) throw new Error(errs.map(([k, v]) => `${k}: ${v.error}`).join(' | '));
    return `Synced ${entries.map(([k, v]) => `${v.records} ${k.includes('analytics') ? 'GA4' : 'Search Console'} records`).join(', ')}.`;
  });

  if (busy === 'callback') return <Spinner label="Finishing connection…" />;

  return (
    <div className="space-y-6">
      <PageHeader icon={Radio} kicker="Official API integrations" title="Connected services" subtitle="Real OAuth 2.0 and REST connections. Access tokens are encrypted on the server (AES-GCM) and never reach the browser." />
      <ErrorBanner message={err} onClose={() => setErr(null)} /><Notice message={ok} />
      {!isAdmin && <Notice tone="info" message="Only workspace owners and admins can connect or disconnect integrations." />}

      {props && (
        <Card className="p-5 space-y-3 border-blue-200">
          <h3 className="text-sm font-bold text-slate-900">Choose your data sources</h3>
          <div className="grid md:grid-cols-3 gap-3 text-xs">
            <div><label className="font-semibold block mb-1">Website</label><select className={inputCls} value={pick.website} onChange={(e) => setPick({ ...pick, website: e.target.value })}><option value="">Select…</option>{websites.map((w) => <option key={w.id} value={w.id}>{w.domain}</option>)}</select>{websites.length === 0 && <div className="text-amber-700 mt-1">Add your website in Website Analyzer first.</div>}</div>
            <div><label className="font-semibold block mb-1">GA4 property</label><select className={inputCls} value={pick.ga4} onChange={(e) => setPick({ ...pick, ga4: e.target.value })}><option value="">None</option>{props.ga4.map((p) => <option key={p.id} value={p.id}>{p.name} — {p.account}</option>)}</select>{props.ga4.length === 0 && <div className="text-amber-700 mt-1">No GA4 properties visible to this Google account.</div>}</div>
            <div><label className="font-semibold block mb-1">Search Console site</label><select className={inputCls} value={pick.gsc} onChange={(e) => setPick({ ...pick, gsc: e.target.value })}><option value="">None</option>{props.gsc.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>{props.gsc.length === 0 && <div className="text-amber-700 mt-1">No Search Console sites visible to this Google account.</div>}</div>
          </div>
          <div className="flex gap-2"><button disabled={busy !== null || (!pick.ga4 && !pick.gsc)} onClick={saveProps} className={btnPrimary}>{busy === 'save' ? 'Syncing…' : 'Save & run first sync'}</button><button onClick={() => setProps(null)} className={btnGhost}>Cancel</button></div>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        <Row title="Google Analytics 4" status={ga ? 'on' : google.length ? 'on' : null} detail={ga?.property_name || (google.length ? 'Select a property' : null)} synced={ga?.last_synced_at}>
          {google.length ? (<>
            <button onClick={loadProps} disabled={!isAdmin || busy !== null} className={btnGhost}>Change property</button>
            <button onClick={sync} disabled={busy !== null || !(ga || gsc)} className={btnPrimary}><RefreshCw className={`w-3.5 h-3.5 ${busy === 'sync' ? 'animate-spin' : ''}`} />Sync now</button>
            <button onClick={() => confirm('Disconnect Google (GA4 + Search Console)?') && run('d', async () => { await callFn('google', { action: 'disconnect', workspace_id: wsId }); })} disabled={!isAdmin} className={btnGhost}><Unplug className="w-3.5 h-3.5" />Disconnect</button>
          </>) : <button onClick={() => oauth('google', {})} disabled={!isAdmin || busy !== null} className={btnPrimary}>Connect Google</button>}
        </Row>
        <Row title="Google Search Console" status={gsc ? 'on' : google.length ? 'on' : null} detail={gsc?.property_name || (google.length ? 'Select a site' : null)} synced={gsc?.last_synced_at}>
          <span className="text-[11px] text-slate-500">Connected together with Google Analytics (one Google sign-in).</span>
        </Row>

        <Row title="WordPress" status={wpInt ? 'on' : null} detail={wpInt?.property_name} synced={wpInt?.last_synced_at}>
          {wpInt ? (<>
            <button disabled={busy !== null} onClick={() => run('wpimp', async () => { const r = await callFn('wordpress', { action: 'import', workspace_id: wsId }); return `Imported ${r.imported} posts.`; })} className={btnPrimary}><RefreshCw className={`w-3.5 h-3.5 ${busy === 'wpimp' ? 'animate-spin' : ''}`} />Import posts</button>
            <button disabled={!isAdmin} onClick={() => run('d', async () => { await callFn('wordpress', { action: 'disconnect', workspace_id: wsId }); })} className={btnGhost}><Unplug className="w-3.5 h-3.5" />Disconnect</button>
          </>) : (
            <form className="w-full space-y-2" onSubmit={(e) => { e.preventDefault(); run('wp', async () => { const r = await callFn('wordpress', { action: 'connect', workspace_id: wsId, ...wp }); setWp({ site_url: '', username: '', app_password: '' }); return `Connected to ${r.site_name} as ${r.user}.`; }); }}>
              <input required className={inputCls} placeholder="https://yoursite.com" value={wp.site_url} onChange={(e) => setWp({ ...wp, site_url: e.target.value })} />
              <input required className={inputCls} placeholder="WordPress username" value={wp.username} onChange={(e) => setWp({ ...wp, username: e.target.value })} />
              <input required type="password" className={inputCls} placeholder="Application Password (xxxx xxxx xxxx …)" value={wp.app_password} onChange={(e) => setWp({ ...wp, app_password: e.target.value })} />
              <button disabled={!isAdmin || busy !== null} className={`${btnPrimary} w-full`}>{busy === 'wp' ? 'Verifying…' : 'Verify & connect'}</button>
              <p className="text-[10px] text-slate-400">WordPress → Users → Profile → Application Passwords. Verified server-side, stored encrypted.</p>
            </form>
          )}
        </Row>

        <Row title="LinkedIn" status={li ? 'on' : null} detail={li?.property_name}>
          {li ? <button disabled={!isAdmin} onClick={() => run('d', async () => { await callFn('social-oauth', { action: 'disconnect', workspace_id: wsId, provider: 'linkedin' }); })} className={btnGhost}><Unplug className="w-3.5 h-3.5" />Disconnect</button>
            : <button disabled={!isAdmin || busy !== null} onClick={() => oauth('social-oauth', { provider: 'linkedin' })} className={btnPrimary}>Connect LinkedIn</button>}
          <span className="text-[11px] text-slate-500 w-full">Lets you publish text posts to your profile from the Social Studio.</span>
        </Row>
        <Row title="Facebook Pages" status={fb ? 'on' : null} detail={fb?.property_name}>
          {fb ? (<>
            {Array.isArray((fb.config as any)?.pages) && (fb.config as any).pages.length > 1 && (
              <select className={`${inputCls} !w-auto`} value={fb.property_id || ''} onChange={(e) => run('pg', async () => { await callFn('social-oauth', { action: 'select_page', workspace_id: wsId, page_id: e.target.value }); })}>{(fb.config as any).pages.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>)}
            <button disabled={!isAdmin} onClick={() => run('d', async () => { await callFn('social-oauth', { action: 'disconnect', workspace_id: wsId, provider: 'meta' }); })} className={btnGhost}><Unplug className="w-3.5 h-3.5" />Disconnect</button>
          </>) : <button disabled={!isAdmin || busy !== null} onClick={() => oauth('social-oauth', { provider: 'meta' })} className={btnPrimary}>Connect Facebook & Instagram</button>}
        </Row>
        <Row title="Instagram Professional" status={ig ? 'on' : null} detail={ig?.property_name}><span className="text-[11px] text-slate-500">Linked automatically with the Facebook Page. Captions are generated here; Instagram requires media to auto-post.</span></Row>
      </div>

      <Card className="p-5 text-xs text-slate-600 space-y-1">
        <div className="font-bold text-slate-800 flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600" />OAuth redirect URI to register with Google, LinkedIn and Meta</div>
        <div className="flex gap-2 items-center"><code className="bg-slate-100 px-2 py-1 rounded font-mono">{redirect}</code><button className={btnGhost} onClick={() => navigator.clipboard.writeText(redirect)}><Copy className="w-3.5 h-3.5" /></button></div>
      </Card>
    </div>
  );
};
