import { HttpError, json, serveWithErrors } from '../_shared/cors.ts';
import { requireMember } from '../_shared/auth.ts';
import { decrypt, encrypt, signState, verifyState } from '../_shared/crypto.ts';

type DB = Awaited<ReturnType<typeof requireMember>>['db'];
const env = (k: string) => { const v = Deno.env.get(k); if (!v) throw new HttpError(500, `${k} is not configured on the server`); return v; };
const GRAPH = 'https://graph.facebook.com/v21.0';

async function jfetch(url: string, init?: RequestInit) {
  const r = await fetch(url, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(502, `${new URL(url).hostname}: ${j.error?.message || j.message || j.error_description || r.status}`);
  return j;
}

async function saveIntegration(db: DB, workspaceId: string, provider: string, accountId: string, name: string, propertyId: string | null, config: Record<string, unknown>, tokenPayload: string, expiresAt: string | null, scopes: string[]) {
  const { data: integ, error } = await db.from('integrations').upsert({
    workspace_id: workspaceId, provider, status: 'connected', account_identifier: accountId, property_id: propertyId, property_name: name, config, updated_at: new Date().toISOString(),
  }, { onConflict: 'workspace_id,provider,account_identifier' }).select('id').single();
  if (error) throw new HttpError(500, error.message);
  await db.from('oauth_tokens').upsert({
    workspace_id: workspaceId, integration_id: integ.id, provider, access_token_encrypted: await encrypt(tokenPayload), token_expires_at: expiresAt, scopes, updated_at: new Date().toISOString(),
  }, { onConflict: 'integration_id' });
  return integ.id as string;
}

Deno.serve(serveWithErrors(async (req) => {
  const body = await req.json();
  const { action, workspace_id, provider } = body;

  if (action === 'auth_url') {
    const ctx = await requireMember(req, workspace_id, ['owner', 'admin']);
    const state = await signState({ w: workspace_id, u: ctx.userId, p: provider });
    const redirect = body.redirect_uri;
    if (!redirect) throw new HttpError(400, 'redirect_uri is required');
    if (provider === 'linkedin') {
      return json({ url: 'https://www.linkedin.com/oauth/v2/authorization?' + new URLSearchParams({
        response_type: 'code', client_id: env('LINKEDIN_CLIENT_ID'), redirect_uri: redirect, state, scope: 'openid profile email w_member_social',
      }) });
    }
    if (provider === 'meta') {
      return json({ url: 'https://www.facebook.com/v21.0/dialog/oauth?' + new URLSearchParams({
        client_id: env('META_APP_ID'), redirect_uri: redirect, state,
        scope: 'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish,business_management',
      }) });
    }
    throw new HttpError(400, 'Unknown provider');
  }

  if (action === 'callback') {
    const st = await verifyState<{ w: string; u: string; p: string }>(body.state);
    const ctx = await requireMember(req, st.w, ['owner', 'admin']);
    if (ctx.userId !== st.u) throw new HttpError(403, 'OAuth state belongs to a different user');
    const redirect = body.redirect_uri;

    if (st.p === 'linkedin') {
      const tok = await jfetch('https://www.linkedin.com/oauth/v2/accessToken', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'authorization_code', code: body.code, redirect_uri: redirect, client_id: env('LINKEDIN_CLIENT_ID'), client_secret: env('LINKEDIN_CLIENT_SECRET') }),
      });
      const me = await jfetch('https://api.linkedin.com/v2/userinfo', { headers: { Authorization: `Bearer ${tok.access_token}` } });
      await saveIntegration(ctx.db, st.w, 'linkedin', me.sub, me.name || me.email || 'LinkedIn member', `urn:li:person:${me.sub}`, { email: me.email },
        tok.access_token, new Date(Date.now() + tok.expires_in * 1000).toISOString(), String(tok.scope || '').split(/[ ,]/));
      return json({ ok: true, provider: 'linkedin', name: me.name });
    }

    if (st.p === 'meta') {
      const short = await jfetch(`${GRAPH}/oauth/access_token?` + new URLSearchParams({ client_id: env('META_APP_ID'), client_secret: env('META_APP_SECRET'), redirect_uri: redirect, code: body.code }));
      const long = await jfetch(`${GRAPH}/oauth/access_token?` + new URLSearchParams({ grant_type: 'fb_exchange_token', client_id: env('META_APP_ID'), client_secret: env('META_APP_SECRET'), fb_exchange_token: short.access_token }));
      const pages = await jfetch(`${GRAPH}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=50&access_token=${long.access_token}`);
      const list = (pages.data || []) as Array<{ id: string; name: string; access_token: string; instagram_business_account?: { id: string; username: string } }>;
      if (!list.length) throw new HttpError(400, 'No Facebook Pages found for this account. You need to be an admin of a Page.');
      const first = list[0];
      const vault = JSON.stringify(list.map((p) => ({ id: p.id, name: p.name, token: p.access_token, ig: p.instagram_business_account || null })));
      const publicPages = list.map((p) => ({ id: p.id, name: p.name, ig: p.instagram_business_account?.username || null }));
      await saveIntegration(ctx.db, st.w, 'facebook', 'meta', first.name, first.id, { pages: publicPages }, vault, null, []);
      if (first.instagram_business_account) {
        await saveIntegration(ctx.db, st.w, 'instagram', 'meta', `@${first.instagram_business_account.username}`, first.instagram_business_account.id, { pages: publicPages }, vault, null, []);
      }
      return json({ ok: true, provider: 'meta', pages: publicPages });
    }
    throw new HttpError(400, 'Unknown provider');
  }

  if (action === 'select_page') {
    const ctx = await requireMember(req, workspace_id, ['owner', 'admin']);
    const { data: fb } = await ctx.db.from('integrations').select('id').eq('workspace_id', workspace_id).eq('provider', 'facebook').eq('status', 'connected').maybeSingle();
    if (!fb) throw new HttpError(400, 'Facebook not connected');
    const { data: tok } = await ctx.db.from('oauth_tokens').select('access_token_encrypted').eq('integration_id', fb.id).single();
    const pages = JSON.parse(await decrypt(tok!.access_token_encrypted)) as Array<{ id: string; name: string; ig: { id: string; username: string } | null }>;
    const page = pages.find((p) => p.id === body.page_id);
    if (!page) throw new HttpError(404, 'Page not found');
    await ctx.db.from('integrations').update({ property_id: page.id, property_name: page.name }).eq('id', fb.id);
    const { data: ig } = await ctx.db.from('integrations').select('id').eq('workspace_id', workspace_id).eq('provider', 'instagram').maybeSingle();
    if (ig) await ctx.db.from('integrations').update(page.ig ? { property_id: page.ig.id, property_name: `@${page.ig.username}`, status: 'connected' } : { status: 'disconnected' }).eq('id', ig.id);
    return json({ ok: true });
  }

  if (action === 'disconnect') {
    const ctx = await requireMember(req, workspace_id, ['owner', 'admin']);
    const providers = provider === 'meta' ? ['facebook', 'instagram'] : ['linkedin'];
    const { data: integs } = await ctx.db.from('integrations').select('id').eq('workspace_id', workspace_id).in('provider', providers);
    for (const i of integs || []) {
      await ctx.db.from('oauth_tokens').delete().eq('integration_id', i.id);
      await ctx.db.from('integrations').update({ status: 'disconnected', property_id: null, property_name: null }).eq('id', i.id);
    }
    return json({ ok: true });
  }

  if (action === 'publish') {
    const ctx = await requireMember(req, workspace_id, ['owner', 'admin']);
    const { data: gc } = await ctx.db.from('generated_content').select('*').eq('id', body.generated_content_id).eq('workspace_id', workspace_id).maybeSingle();
    if (!gc) throw new HttpError(404, 'Content not found');
    const platform = gc.platform as string;
    if (!['linkedin', 'facebook'].includes(platform)) {
      throw new HttpError(400, platform === 'instagram' ? 'Instagram requires an image/video to publish, so posting text-only captions is not possible via the API. Copy the caption instead.' : 'This content type cannot be published to a social network');
    }
    const { data: integ } = await ctx.db.from('integrations').select('id,property_id').eq('workspace_id', workspace_id).eq('provider', platform).eq('status', 'connected').maybeSingle();
    if (!integ) throw new HttpError(400, `${platform} is not connected`);
    const { data: tok } = await ctx.db.from('oauth_tokens').select('access_token_encrypted').eq('integration_id', integ.id).single();
    const secret = await decrypt(tok!.access_token_encrypted);
    let link: string | null = null;
    if (platform === 'linkedin') {
      const r = await jfetch('https://api.linkedin.com/v2/ugcPosts', {
        method: 'POST', headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json', 'X-Restli-Protocol-Version': '2.0.0' },
        body: JSON.stringify({ author: integ.property_id, lifecycleState: 'PUBLISHED', specificContent: { 'com.linkedin.ugc.ShareContent': { shareCommentary: { text: gc.body }, shareMediaCategory: 'NONE' } }, visibility: { 'com.linkedin.ugc.MemberNetworkVisibility': 'PUBLIC' } }),
      });
      link = r.id ? `https://www.linkedin.com/feed/update/${r.id}` : null;
    } else {
      const pages = JSON.parse(secret) as Array<{ id: string; token: string }>;
      const page = pages.find((p) => p.id === integ.property_id) || pages[0];
      const r = await jfetch(`${GRAPH}/${page.id}/feed`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ message: gc.body, access_token: page.token }) });
      link = r.id ? `https://www.facebook.com/${r.id}` : null;
    }
    await ctx.db.from('generated_content').update({ status: 'published', updated_at: new Date().toISOString() }).eq('id', gc.id);
    await ctx.db.from('content_items').insert({ workspace_id, title: gc.title, platform, status: 'published', url: link, content_body: gc.body, published_at: new Date().toISOString() });
    await ctx.db.from('audit_logs').insert({ workspace_id, user_id: ctx.userId, action: `${platform}.publish`, resource_type: 'generated_content', resource_id: gc.id, details: { link } });
    return json({ ok: true, link });
  }

  throw new HttpError(400, 'Unknown action');
}));
