import { marked } from 'npm:marked@12';
import { HttpError, json, serveWithErrors } from '../_shared/cors.ts';
import { requireMember } from '../_shared/auth.ts';
import { decrypt, encrypt } from '../_shared/crypto.ts';
import { safeFetch } from '../_shared/ssrf.ts';
import { rescoreContent } from '../_shared/score.ts';

const stripHtml = (h: string) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

function normalizeSite(input: string): string {
  let u = input.trim();
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  const url = new URL(u);
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

async function wpFetch(site: string, path: string, auth: string, opts: { method?: string; body?: unknown } = {}) {
  return safeFetch(`${site}/wp-json${path}`, {
    method: opts.method || 'GET',
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    maxBytes: 8_000_000,
  });
}

async function getCreds(db: Awaited<ReturnType<typeof requireMember>>['db'], workspaceId: string) {
  const { data: integ } = await db.from('integrations').select('id,config,status').eq('workspace_id', workspaceId).eq('provider', 'wordpress').maybeSingle();
  if (!integ || integ.status !== 'connected') throw new HttpError(400, 'WordPress is not connected. Connect it in Integrations Hub first.');
  const { data: tok } = await db.from('oauth_tokens').select('access_token_encrypted').eq('integration_id', integ.id).maybeSingle();
  if (!tok) throw new HttpError(400, 'WordPress credentials missing — reconnect.');
  const cfg = integ.config as { site_url: string; username: string };
  const auth = btoa(`${cfg.username}:${await decrypt(tok.access_token_encrypted)}`);
  return { integ, site: cfg.site_url, auth };
}

Deno.serve(serveWithErrors(async (req) => {
  const body = await req.json();
  const { action, workspace_id } = body;

  if (action === 'connect') {
    const ctx = await requireMember(req, workspace_id, ['owner', 'admin']);
    const site = normalizeSite(body.site_url || '');
    const auth = btoa(`${body.username}:${String(body.app_password || '').replace(/\s+/g, ' ')}`);
    const me = await wpFetch(site, '/wp/v2/users/me?context=edit', auth);
    if (me.status === 401 || me.status === 403) throw new HttpError(400, 'WordPress rejected these credentials. Use your username + an Application Password (Users → Profile → Application Passwords).');
    if (me.status === 404) throw new HttpError(400, 'WordPress REST API not found at this URL. Check the site address.');
    if (me.status !== 200) throw new HttpError(400, `WordPress responded with HTTP ${me.status}`);
    const user = JSON.parse(me.text);
    if (!(user.capabilities?.edit_posts)) throw new HttpError(400, 'This WordPress user cannot edit posts. Use an Editor/Administrator account.');
    let siteName = new URL(site).hostname;
    try { const root = await safeFetch(`${site}/wp-json`); siteName = JSON.parse(root.text).name || siteName; } catch { /* optional */ }
    await ctx.db.from('integrations').update({ status: 'disconnected' }).eq('workspace_id', workspace_id).eq('provider', 'wordpress');
    const { data: integ, error } = await ctx.db.from('integrations').upsert({
      workspace_id, provider: 'wordpress', status: 'connected', account_identifier: new URL(site).hostname,
      property_name: siteName, property_id: site, config: { site_url: site, username: body.username, wp_user: user.name }, updated_at: new Date().toISOString(),
    }, { onConflict: 'workspace_id,provider,account_identifier' }).select('id').single();
    if (error) throw new HttpError(500, error.message);
    await ctx.db.from('oauth_tokens').upsert({
      workspace_id, integration_id: integ.id, provider: 'wordpress', access_token_encrypted: await encrypt(String(body.app_password)), updated_at: new Date().toISOString(),
    }, { onConflict: 'integration_id' });
    return json({ ok: true, site_name: siteName, user: user.name });
  }

  if (action === 'disconnect') {
    const ctx = await requireMember(req, workspace_id, ['owner', 'admin']);
    const { data: integ } = await ctx.db.from('integrations').select('id').eq('workspace_id', workspace_id).eq('provider', 'wordpress');
    for (const i of integ || []) {
      await ctx.db.from('oauth_tokens').delete().eq('integration_id', i.id);
      await ctx.db.from('integrations').update({ status: 'disconnected' }).eq('id', i.id);
    }
    return json({ ok: true });
  }

  if (action === 'import') {
    const ctx = await requireMember(req, workspace_id);
    const { site, auth, integ } = await getCreds(ctx.db, workspace_id);
    let imported = 0;
    for (let page = 1; page <= 5; page++) {
      const r = await wpFetch(site, `/wp/v2/posts?per_page=50&page=${page}&status=publish,draft,future&_embed=wp:term&context=edit`, auth);
      if (r.status === 400) break; // past last page
      if (r.status !== 200) throw new HttpError(502, `WordPress returned HTTP ${r.status} while importing`);
      const posts = JSON.parse(r.text) as Array<Record<string, any>>;
      for (const p of posts) {
        const terms = (p._embedded?.['wp:term'] || []).flat() as Array<{ taxonomy: string; name: string }>;
        const content = stripHtml(p.content?.raw || p.content?.rendered || '');
        const row = {
          workspace_id, title: stripHtml(p.title?.raw || p.title?.rendered || '(untitled)'), slug: p.slug, platform: 'blog',
          status: p.status === 'publish' ? 'published' : p.status === 'future' ? 'scheduled' : 'draft',
          external_id: `wp:${p.id}`, url: p.link, content_body: content.slice(0, 20000),
          published_at: p.status === 'publish' ? p.date_gmt + 'Z' : null, scheduled_for: p.status === 'future' ? p.date_gmt + 'Z' : null,
          categories: terms.filter((t) => t.taxonomy === 'category').map((t) => t.name), tags: terms.filter((t) => t.taxonomy === 'post_tag').map((t) => t.name),
          updated_at: new Date().toISOString(),
        };
        const { data: ex } = await ctx.db.from('content_items').select('id').eq('workspace_id', workspace_id).eq('external_id', row.external_id).maybeSingle();
        if (ex) await ctx.db.from('content_items').update(row).eq('id', ex.id);
        else await ctx.db.from('content_items').insert(row);
        imported++;
      }
      if (posts.length < 50) break;
    }
    await ctx.db.from('integrations').update({ last_synced_at: new Date().toISOString() }).eq('id', integ.id);
    await rescoreContent(ctx.db, workspace_id);
    return json({ imported });
  }

  if (action === 'publish') {
    const ctx = await requireMember(req, workspace_id);
    const { site, auth } = await getCreds(ctx.db, workspace_id);
    const { data: gc } = await ctx.db.from('generated_content').select('*').eq('id', body.generated_content_id).eq('workspace_id', workspace_id).maybeSingle();
    if (!gc) throw new HttpError(404, 'Content not found');
    if (gc.platform !== 'blog') throw new HttpError(400, 'Only blog articles can be sent to WordPress');
    const status = body.status === 'publish' ? 'publish' : 'draft';
    if (status === 'publish' && !['owner', 'admin'].includes(ctx.role)) throw new HttpError(403, 'Only owners/admins can publish live. Send as draft instead.');
    // drop leading H1 (WordPress renders the title itself)
    const md = String(gc.body).replace(/^\s*#\s+.+\n+/, '');
    let html = await marked.parse(md);
    if (Array.isArray(gc.faq) && gc.faq.length) {
      const faqHtml = gc.faq.map((f: { question: string; answer: string }) => `<h3>${f.question}</h3><p>${f.answer}</p>`).join('');
      html += `<h2>Frequently Asked Questions</h2>${faqHtml}`;
    }
    const r = await wpFetch(site, '/wp/v2/posts', auth, { method: 'POST', body: { title: gc.title, content: html, excerpt: gc.meta_description || '', status } });
    if (r.status !== 201 && r.status !== 200) throw new HttpError(502, `WordPress refused the post (HTTP ${r.status}): ${r.text.slice(0, 200)}`);
    const post = JSON.parse(r.text);
    await ctx.db.from('generated_content').update({ status: status === 'publish' ? 'published' : 'review', updated_at: new Date().toISOString() }).eq('id', gc.id);
    await ctx.db.from('content_items').insert({
      workspace_id, title: gc.title, slug: post.slug, platform: 'blog', status: status === 'publish' ? 'published' : 'draft',
      external_id: `wp:${post.id}`, url: post.link, content_body: String(gc.body).slice(0, 20000), published_at: status === 'publish' ? new Date().toISOString() : null,
    });
    await ctx.db.from('audit_logs').insert({ workspace_id, user_id: ctx.userId, action: `wordpress.${status}`, resource_type: 'generated_content', resource_id: gc.id, details: { wp_id: post.id, link: post.link } });
    return json({ id: post.id, link: post.link, edit_link: `${site}/wp-admin/post.php?post=${post.id}&action=edit`, status });
  }

  throw new HttpError(400, 'Unknown action');
}));
