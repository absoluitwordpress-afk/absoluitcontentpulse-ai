import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { HttpError } from './cors.ts';

export type Role = 'owner' | 'admin' | 'editor' | 'viewer';

export function serviceClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
}

export interface AuthContext {
  userId: string;
  email: string | undefined;
  role: Role;
  db: SupabaseClient; // service-role client (bypasses RLS) — only use AFTER membership is verified
}

/**
 * Verifies the caller's JWT and that they belong to `workspaceId` with one of `allowed` roles.
 */
export async function requireMember(
  req: Request,
  workspaceId: string | undefined,
  allowed: Role[] = ['owner', 'admin', 'editor'],
): Promise<AuthContext> {
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Missing Authorization header');
  if (!workspaceId) throw new HttpError(400, 'workspace_id is required');
  const db = serviceClient();
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Invalid or expired session');
  const { data: m } = await db
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', data.user.id)
    .maybeSingle();
  if (!m) throw new HttpError(403, 'You are not a member of this workspace');
  if (!allowed.includes(m.role as Role)) throw new HttpError(403, `Your role (${m.role}) cannot do this`);
  return { userId: data.user.id, email: data.user.email, role: m.role as Role, db };
}

export async function logUsage(db: SupabaseClient, workspaceId: string, metric: string, quantity: number) {
  await db.from('usage_records').insert({ workspace_id: workspaceId, metric, quantity });
}
