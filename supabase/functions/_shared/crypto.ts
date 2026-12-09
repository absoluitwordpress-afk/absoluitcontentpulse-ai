// AES-GCM encryption for secrets stored in oauth_tokens. Key comes from ENCRYPTION_KEY (any strong string).
async function key(): Promise<CryptoKey> {
  const secret = Deno.env.get('ENCRYPTION_KEY');
  if (!secret || secret.length < 16) throw new Error('ENCRYPTION_KEY secret is not set (min 16 chars)');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  return crypto.subtle.importKey('raw', hash, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function encrypt(plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(plain)));
  return `${b64(iv)}.${b64(ct)}`;
}

export async function decrypt(blob: string): Promise<string> {
  const [iv, ct] = blob.split('.');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await key(), unb64(ct));
  return new TextDecoder().decode(pt);
}

/** HMAC-signed OAuth `state` so callbacks can't be forged or replayed across users/workspaces. */
async function hmacKey(): Promise<CryptoKey> {
  const secret = Deno.env.get('ENCRYPTION_KEY') ?? '';
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signState(payload: Record<string, unknown>): Promise<string> {
  const body = btoa(JSON.stringify({ ...payload, exp: Date.now() + 15 * 60_000 }));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(), new TextEncoder().encode(body)));
  return `${body}.${b64(sig)}`;
}

export async function verifyState<T = Record<string, unknown>>(state: string): Promise<T> {
  const [body, sig] = state.split('.');
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(), unb64(sig), new TextEncoder().encode(body));
  if (!ok) throw new Error('Invalid OAuth state');
  const parsed = JSON.parse(atob(body));
  if (parsed.exp < Date.now()) throw new Error('OAuth state expired — please try connecting again');
  return parsed as T;
}
