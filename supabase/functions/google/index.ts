import { HttpError, json, serveWithErrors } from '../_shared/cors.ts';
import { requireMember } from '../_shared/auth.ts';
import { decrypt, encrypt, signState, verifyState } from '../_shared/crypto.ts';
import { rescoreContent } from '../_shared/score.ts';

type DB = Awaited<ReturnType<typeof requireMember>>['db'];

const SCOPES = [
  'https://www.googleapis.com/auth/analytics.readonly',
  'https://www.googleapis.com/auth/webmasters.readonly',
  'openid', 'email',
];
const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new HttpError(500, `${k} is not configured on the server`);
  return v;
};

async function tokenRequest(params: Record<string, string>) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env('GOOGLE_OAUTH_CLIENT_ID'), client_secret: env('GOOGLE_OAUTH_CLIENT_SECRET'), ...params }),
  });
  const j = await r.json();
  if (!r.ok) throw new HttpError(400, `Google token error: ${j.error_description || j.error}`);
  return j as { access_token: string; refresh_token?: string; expires_in: number; scope: string };
}

async function accessTokenFor(db: DB, integrationId: string): Promise<string> {
  const { data: tok } = await db.from('oauth_tokens').select('*').eq('integration_id', integrationId).maybeSingle();
  if (!tok) throw new HttpError(400, 'Google is not connected — reconnect in Integrations Hub.');
  if (tok.token_expires_at && new Date(tok.token_expires_at).getTime() > Date.now() + 60_000) return await decrypt(tok.access_token_encrypted);
  if (!tok.refresh_token_encrypted) throw new HttpError(400, 'Google session expired — reconnect.');
  const fresh = await tokenRequest({ grant_type: 'refresh_token', refresh_token: await decrypt(tok.refresh_token_encrypted) });
  await db.from('oauth_tokens').update({
    access_token_encrypted: await encrypt(fresh.access_token), token_expires_at: new Date(Date.now() + fresh.expires_in * 1000).toISOString(), updated_at: new Date().toISOString(),
  }).eq('id', tok.id);
  return fresh.access_token;
}

async function g(url: string, token: string, init?: RequestInit) {
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init?.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(r.status === 401 ? 401 : 502, `Google API error: ${j.error?.message || r.status}`);
  return j;
}

async function listProperties(token: string) {
  const out: { ga4: { id: string; name: string; account: string }[]; gsc: { id: string; name: string; level: string }[] } = { ga4: [], gsc: [] };
  try {
    const ga = await g('https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200', token);
    for (const a of ga.accountSummaries || []) for (const p of a.propertySummaries || []) out.ga4.push({ id: p.property, name: p.displayName, account: a.displayName });
  } catch (e) { console.warn('GA4 list failed', e); }
  try {
    const sc = await g('https://www.googleapis.com/webmasters/v3/sites', token);
    for (const s of sc.siteEntry || []) out.gsc.push({ id: s.siteUrl, name: s.siteUrl, level: s.permissionLevel });
  } catch (e) { console.warn('GSC list failed', e); }
  return out;
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => ymd(new Date(Date.now() - n * 86400000));

async function syncGa4(db: DB, workspaceId: string, websiteId: string, propertyId: string, token: string) {
  const base = `https://analyticsdata.googleapis.com/v1beta/${propertyId}:runReport`;
  let records = 0;
  const r1 = await g(base, token, {
    method: 'POST',
    body: JSON.stringify({
      dateRanges: [{ startDate: '90daysAgo', endDate: 'today' }],
      dimensions: [{ name: 'date' }, { name: 'sessionSource' }, { name: 'sessionMedium' }, { name: 'deviceCategory' }],
      metrics: ['totalUsers', 'newUsers', 'sessions', 'engagedSessions', 'screenPageViews', 'engagementRate', 'averageSessionDuration'].map((name) => ({ name })),
      limit: 10000,
    }),
  });
  const rows = (r1.rows || []).map((row: { dimensionValues: { value: string }[]; metricValues: { value: string }[] }) => {
    const [d, source, medium, device] = row.dimensionValues.map((x) => x.value);
    const m = row.metricValues.map((x) => Number(x.value));
    return {
      workspace_id: workspaceId, website_id: websiteId, date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`,
      source: source || '(direct)', medium: medium || '(none)', device_category: device || 'desktop',
      users: Math.round(m[0]), new_users: Math.round(m[1]), sessions: Math.round(m[2]), engaged_sessions: Math.round(m[3]), views: Math.round(m[4]),
      engagement_rate: Math.round(m[5] * 10000) / 100, avg_session_duration: Math.round(m[6] * 100) / 100,
    };
  });
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from('traffic_metrics').upsert(rows.slice(i, i + 500), { onConflict: 'website_id,date,source,medium,device_category' });
    if (error) throw new HttpError(500, error.message);
  }
  records += rows.length;

  // Page-level metrics (last 28 days) → content_metrics for items whose URL path matches
  const r2 = await g(base, token, {
    method: 'POST',
    body: JSON.stringify({
      dateRanges: [{ startDate: '28daysAgo', endDate: 'today' }],
      dimensions: [{ name: 'pagePath' }],
      metrics: ['screenPageViews', 'engagedSessions', 'keyEvents', 'bounceRate', 'averageSessionDuration'].map((name) => ({ name })),
      limit: 2000,
    }),
  });
  const { data: items } = await db.from('content_items').select('id,url').eq('workspace_id', workspaceId).not('url', 'is', null);
  const byPath = new Map<string, string>();
  for (const it of items || []) { try { byPath.set(new URL(it.url).pathname.replace(/\/+$/, '') || '/', it.id); } catch { /* skip */ } }
  const today = ymd(new Date());
  const metricRows = [];
  for (const row of r2.rows || []) {
    const path = (row.dimensionValues[0].value as string).split('?')[0].replace(/\/+$/, '') || '/';
    const id = byPath.get(path);
    if (!id) continue;
    const m = row.metricValues.map((x: { value: string }) => Number(x.value));
    metricRows.push({ workspace_id: workspaceId, content_item_id: id, date: today, views: Math.round(m[0]), engagements: Math.round(m[1]), conversions: Math.round(m[2]), bounce_rate: Math.round(m[3] * 10000) / 100, avg_time_on_page_seconds: Math.round(m[4]) });
  }
  if (metricRows.length) await db.from('content_metrics').upsert(metricRows, { onConflict: 'content_item_id,date' });
  return records + metricRows.length;
}

async function syncGsc(db: DB, workspaceId: string, websiteId: string, siteUrl: string, token: string) {
  const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
  const end = daysAgo(3), start = daysAgo(31);
  const q = await g(endpoint, token, { method: 'POST', body: JSON.stringify({ startDate: start, endDate: end, dimensions: ['query', 'page'], rowLimit: 5000 }) });
  const rows = (q.rows || []).map((r: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }) => {
    const opp = r.position >= 8 && r.position <= 20 && r.impressions >= 50 ? 'page_one_striking_distance'
      : r.position < 10 && r.impressions >= 100 && r.ctr < 0.02 ? 'high_impression_low_ctr' : 'none';
    return { workspace_id: workspaceId, website_id: websiteId, query: r.keys[0], page_url: r.keys[1], date: end, clicks: r.clicks, impressions: r.impressions, ctr: Math.round(r.ctr * 10000) / 10000, average_position: Math.round(r.position * 100) / 100, opportunity_type: opp };
  });
  await db.from('keyword_metrics').delete().eq('website_id', websiteId);
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from('keyword_metrics').insert(rows.slice(i, i + 500));
    if (error) throw new HttpError(500, error.message);
  }
  const d = await g(endpoint, token, { method: 'POST', body: JSON.stringify({ startDate: daysAgo(90), endDate: end, dimensions: ['date'], rowLimit: 200 }) });
  const daily = (d.rows || []).map((r: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }) => ({
    workspace_id: workspaceId, website_id: websiteId, date: r.keys[0], clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, average_position: r.position,
  }));
  if (daily.length) await db.from('search_daily').upsert(daily, { onConflict: 'website_id,date' });
  return rows.length + daily.length;
}

Deno.serve(serveWithErrors(async (req) => {
  const body = await req.json();
  const { action, workspace_id } = body;

  if (action === 'auth_url') {
    const ctx = await requireMember(req, workspace_id, ['owner', 'admin']);
    const state = await signState({ w: workspace_id, u: ctx.userId });
    const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: env('GOOGLE_OAUTH_CLIENT_ID'), redirect_uri: body.redirect_uri || env('GOOGLE_REDIRECT_URI'), response_type: 'code',
      scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
    });
    return json({ url });
  }

  if (action === 'callback') {
    const st = await verifyState<{ w: string; u: string }>(body.state);
    const ctx = await requireMember(req, st.w, ['owner', 'admin']);
    if (ctx.userId !== st.u) throw new HttpError(403, 'OAuth state belongs to a different user');
    const tok = await tokenRequest({ grant_type: 'authorization_code', code: body.code, redirect_uri: body.redirect_uri || env('GOOGLE_REDIRECT_URI') });
    const who = await g('https://openidconnect.googleapis.com/v1/userinfo', tok.access_token).catch(() => ({ email: '' }));
    for (const provider of ['google_analytics_4', 'google_search_console']) {
      const { data: integ, error } = await ctx.db.from('integrations').upsert({
        workspace_id: st.w, provider, status: 'connected', account_identifier: who.email || 'google', config: { google_email: who.email }, updated_at: new Date().toISOString(),
      }, { onConflict: 'workspace_id,provider,account_identifier' }).select('id').single();
      if (error) throw new HttpError(500, error.message);
      const { data: old } = await ctx.db.from('oauth_tokens').select('refresh_token_encrypted').eq('integration_id', integ.id).maybeSingle();
      await ctx.db.from('oauth_tokens').upsert({
        workspace_id: st.w, integration_id: integ.id, provider, access_token_encrypted: await encrypt(tok.access_token),
        refresh_token_encrypted: tok.refresh_token ? await encrypt(tok.refresh_token) : old?.refresh_token_encrypted ?? null,
        token_expires_at: new Date(Date.now() + tok.expires_in * 1000).toISOString(), scopes: tok.scope.split(' '), updated_at: new Date().toISOString(),
      }, { onConflict: 'integration_id' });
    }
    return json({ ok: true, workspace_id: st.w, email: who.email, properties: await listProperties(tok.access_token) });
  }

  if (action === 'list_properties') {
    const ctx = await requireMember(req, workspace_id, ['owner', 'admin']);
    const { data: integ } = await ctx.db.from('integrations').select('id').eq('workspace_id', workspace_id).eq('provider', 'google_search_console').eq('status', 'connected').limit(1).maybeSingle();
    if (!integ) throw new HttpError(400, 'Google is not connected');
    return json({ properties: await listProperties(await accessTokenFor(ctx.db, integ.id)) });
  }

  if (action === 'select_property') {
    const ctx = await requireMember(req, workspace_id, ['owner', 'admin']);
    const { provider, property_id, property_name, website_id } = body;
    if (!['google_analytics_4', 'google_search_console'].includes(provider)) throw new HttpError(400, 'Invalid provider');
    const { data: integ } = await ctx.db.from('integrations').select('id,config').eq('workspace_id', workspace_id).eq('provider', provider).eq('status', 'connected').limit(1).maybeSingle();
    if (!integ) throw new HttpError(400, 'Not connected');
    await ctx.db.from('integrations').update({ property_id, property_name: property_name || property_id, config: { ...(integ.config as object), website_id } }).eq('id', integ.id);
    return json({ ok: true });
  }

  if (action === 'sync') {
    const ctx = await requireMember(req, workspace_id);
    const { data: integs } = await ctx.db.from('integrations').select('*').eq('workspace_id', workspace_id).in('provider', ['google_analytics_4', 'google_search_console']).eq('status', 'connected').not('property_id', 'is', null);
    if (!integs?.length) throw new HttpError(400, 'Connect Google and choose a GA4 property and/or Search Console site first.');
    const result: Record<string, { records?: number; error?: string }> = {};
    for (const integ of integs) {
      const websiteId = (integ.config as { website_id?: string }).website_id || body.website_id;
      const { data: job } = await ctx.db.from('sync_jobs').insert({ workspace_id, provider: integ.provider, status: 'running', started_at: new Date().toISOString() }).select('id').single();
      try {
        if (!websiteId) throw new HttpError(400, 'No website linked to this property — re-select the property.');
        const token = await accessTokenFor(ctx.db, integ.id);
        const n = integ.provider === 'google_analytics_4'
          ? await syncGa4(ctx.db, workspace_id, websiteId, integ.property_id, token)
          : await syncGsc(ctx.db, workspace_id, websiteId, integ.property_id, token);
        await ctx.db.from('integrations').update({ last_synced_at: new Date().toISOString(), status: 'connected' }).eq('id', integ.id);
        await ctx.db.from('sync_jobs').update({ status: 'completed', records_synced: n, completed_at: new Date().toISOString() }).eq('id', job!.id);
        await ctx.db.from('usage_records').insert({ workspace_id, metric: 'synced_records', quantity: n });
        result[integ.provider] = { records: n };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await ctx.db.from('sync_jobs').update({ status: 'failed', error_message: msg, completed_at: new Date().toISOString() }).eq('id', job!.id);
        result[integ.provider] = { error: msg };
      }
    }
    await rescoreContent(ctx.db, workspace_id);
    return json({ result });
  }

  if (action === 'disconnect') {
    const ctx = await requireMember(req, workspace_id, ['owner', 'admin']);
    const { data: integs } = await ctx.db.from('integrations').select('id').eq('workspace_id', workspace_id).in('provider', ['google_analytics_4', 'google_search_console']);
    for (const i of integs || []) {
      await ctx.db.from('oauth_tokens').delete().eq('integration_id', i.id);
      await ctx.db.from('integrations').update({ status: 'disconnected', property_id: null, property_name: null }).eq('id', i.id);
    }
    return json({ ok: true });
  }

  throw new HttpError(400, 'Unknown action');
}));
