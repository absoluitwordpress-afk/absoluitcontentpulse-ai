import { corsHeaders, json } from '../_shared/cors.ts';
import { serviceClient } from '../_shared/auth.ts';

/**
 * Public endpoint for website forms / CRMs to push leads into a workspace.
 * POST /functions/v1/lead-webhook?key=<workspace lead_webhook_key>
 * JSON body: { name, email, company, page_url, source, campaign, value, status }
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const key = new URL(req.url).searchParams.get('key') || req.headers.get('x-webhook-key');
    if (!key || key.length < 20) return json({ error: 'Missing key' }, 401);
    const db = serviceClient();
    const { data: ws } = await db.from('workspaces').select('id').eq('settings->>lead_webhook_key', key).maybeSingle();
    if (!ws) return json({ error: 'Invalid key' }, 401);
    const b = await req.json().catch(() => ({}));
    const email = String(b.email || '').trim().slice(0, 200);
    if (!email && !b.name) return json({ error: 'name or email required' }, 400);
    const pageUrl = b.page_url ? String(b.page_url).slice(0, 500) : null;
    let contentId: string | null = null;
    if (pageUrl) {
      const { data: ci } = await db.from('content_items').select('id').eq('workspace_id', ws.id).eq('url', pageUrl).maybeSingle();
      contentId = ci?.id ?? null;
    }
    const status = ['lead', 'qualified', 'customer', 'lost'].includes(b.status) ? b.status : 'lead';
    const { error } = await db.from('conversions').insert({
      workspace_id: ws.id, content_item_id: contentId, page_url: pageUrl, lead_name: b.name ? String(b.name).slice(0, 200) : null,
      lead_email: email || null, lead_company: b.company ? String(b.company).slice(0, 200) : null, status,
      source: b.source ? String(b.source).slice(0, 100) : 'webhook', campaign_name: b.campaign ? String(b.campaign).slice(0, 200) : null,
      value: Math.max(0, Number(b.value) || 0),
    });
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'error' }, 500);
  }
});
