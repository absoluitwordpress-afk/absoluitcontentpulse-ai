import { HttpError } from './cors.ts';

function ipv4ToParts(ip: string): number[] | null {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  return p.every((n) => n >= 0 && n <= 255) ? p : null;
}

export function isPrivateIp(ip: string): boolean {
  const v4 = ipv4ToParts(ip);
  if (v4) {
    const [a, b] = v4;
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6 === '::1' || v6 === '::') return true;
  if (v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80')) return true;
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIp(mapped[1]);
  return false;
}

async function resolveHost(host: string): Promise<string[]> {
  const out: string[] = [];
  for (const type of ['A', 'AAAA'] as const) {
    try {
      out.push(...(await Deno.resolveDns(host, type)));
    } catch { /* no records, or resolveDns unsupported in this runtime */ }
  }
  if (out.length) return out;
  // Fallback: DNS-over-HTTPS (used when the runtime has no native resolver)
  for (const [type, code] of [['A', 1], ['AAAA', 28]] as const) {
    try {
      const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`, { headers: { Accept: 'application/dns-json' } });
      const j = await r.json();
      for (const a of j.Answer || []) if (a.type === code) out.push(a.data);
    } catch { /* ignore */ }
  }
  return out;
}

/** Throws HttpError(400) unless the URL is public http(s) and every DNS answer is a public address. */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new HttpError(400, 'Malformed URL');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new HttpError(400, 'Only http(s) URLs are allowed');
  if (u.username || u.password) throw new HttpError(400, 'Credentials in URL are not allowed');
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
    throw new HttpError(400, 'Private/internal hosts are blocked');
  }
  if (ipv4ToParts(host) || host.includes(':')) {
    if (isPrivateIp(host)) throw new HttpError(400, 'Private/internal addresses are blocked');
    return u;
  }
  const addrs = await resolveHost(host);
  if (addrs.length === 0) throw new HttpError(400, `Could not resolve host "${host}"`);
  if (addrs.some(isPrivateIp)) throw new HttpError(400, 'Host resolves to a private/internal address');
  return u;
}

export interface SafeResponse {
  status: number;
  url: string;
  contentType: string;
  text: string;
  headers: Headers;
}

/** fetch with per-hop SSRF validation, timeout and body size cap. */
export async function safeFetch(
  url: string,
  opts: { timeoutMs?: number; maxBytes?: number; headers?: Record<string, string>; method?: string; body?: string } = {},
): Promise<SafeResponse> {
  const { timeoutMs = 12000, maxBytes = 2_000_000, headers = {}, method = 'GET', body } = opts;
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    await assertPublicUrl(current);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(current, {
        method,
        body,
        redirect: 'manual',
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'AbsoluitContentPulseBot/1.0 (+https://absoluit.com)',
          Accept: 'text/html,application/xhtml+xml,application/xml,text/plain;q=0.9,*/*;q=0.5',
          ...headers,
        },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        current = new URL(res.headers.get('location')!, current).toString();
        await res.body?.cancel();
        continue;
      }
      const reader = res.body?.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.length;
          if (total > maxBytes) {
            await reader.cancel();
            break;
          }
          chunks.push(value);
        }
      }
      const buf = new Uint8Array(Math.min(total, maxBytes));
      let off = 0;
      for (const c of chunks) {
        buf.set(c.subarray(0, Math.max(0, buf.length - off)), off);
        off += c.length;
      }
      return {
        status: res.status,
        url: current,
        contentType: res.headers.get('content-type') || '',
        text: new TextDecoder().decode(buf),
        headers: res.headers,
      };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new HttpError(400, 'Too many redirects');
}
