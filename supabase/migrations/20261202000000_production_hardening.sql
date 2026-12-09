-- =========================================================================
-- PRODUCTION HARDENING: signup bootstrap, complete RLS, helper RPCs
-- Run AFTER 20261130000000_init_schema.sql
-- =========================================================================

-- ---------- Extra tables ----------
CREATE TABLE IF NOT EXISTS public.search_daily (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    website_id UUID NOT NULL REFERENCES public.websites(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    clicks INT DEFAULT 0,
    impressions INT DEFAULT 0,
    ctr NUMERIC(6,5) DEFAULT 0,
    average_position NUMERIC(6,2) DEFAULT 0,
    UNIQUE (website_id, date)
);
ALTER TABLE public.search_daily ENABLE ROW LEVEL SECURITY;

-- traffic_metrics: one row per day/source/medium/device per website (upsert target)
CREATE UNIQUE INDEX IF NOT EXISTS uq_traffic_metrics_dim
  ON public.traffic_metrics (website_id, date, source, medium, device_category);

ALTER TABLE public.integrations ALTER COLUMN account_identifier SET DEFAULT '';
UPDATE public.integrations SET account_identifier = '' WHERE account_identifier IS NULL;
ALTER TABLE public.integrations ALTER COLUMN account_identifier SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_oauth_tokens_integration ON public.oauth_tokens (integration_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_websites_workspace_domain ON public.websites (workspace_id, domain);
CREATE UNIQUE INDEX IF NOT EXISTS uq_competitors_workspace_domain ON public.competitor_websites (workspace_id, domain);

-- Per-row sync trail for content
ALTER TABLE public.content_items ADD COLUMN IF NOT EXISTS external_id TEXT;
CREATE INDEX IF NOT EXISTS idx_content_items_external ON public.content_items (workspace_id, external_id);

-- ---------- Helper functions ----------
CREATE OR REPLACE FUNCTION public.has_workspace_role(target_workspace_id UUID, roles TEXT[])
RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = target_workspace_id AND user_id = auth.uid() AND role = ANY(roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.has_workspace_access(target_workspace_id UUID)
RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = target_workspace_id AND user_id = auth.uid()
  );
$$;

-- ---------- Signup bootstrap: profile + personal workspace ----------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  ws_id UUID;
  display_name TEXT;
  base_slug TEXT;
BEGIN
  display_name := COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1));
  INSERT INTO public.profiles (id, email, full_name) VALUES (NEW.id, NEW.email, display_name)
  ON CONFLICT (id) DO NOTHING;

  base_slug := regexp_replace(lower(split_part(NEW.email, '@', 1)), '[^a-z0-9]+', '-', 'g')
               || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
  INSERT INTO public.workspaces (name, slug, type, created_by, is_demo, settings)
  VALUES (
    display_name || '''s Workspace', base_slug, 'business', NEW.id, FALSE,
    jsonb_build_object(
      'theme','light','default_currency','USD',
      'lead_webhook_key', replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-',''),
      'brand', jsonb_build_object('company','','voice','','audience','','goals','','offerings','')
    )
  ) RETURNING id INTO ws_id;
  INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES (ws_id, NEW.id, 'owner');
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Create an extra workspace (agency clients etc.)
CREATE OR REPLACE FUNCTION public.create_workspace(ws_name TEXT, ws_type TEXT DEFAULT 'business')
RETURNS public.workspaces LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ws public.workspaces;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  IF ws_type NOT IN ('individual','business','agency') THEN RAISE EXCEPTION 'Invalid type'; END IF;
  INSERT INTO public.workspaces (name, slug, type, created_by, settings)
  VALUES (
    ws_name,
    regexp_replace(lower(ws_name), '[^a-z0-9]+', '-', 'g') || '-' || substr(replace(gen_random_uuid()::text,'-',''),1,6),
    ws_type, auth.uid(),
    jsonb_build_object(
      'theme','light','default_currency','USD',
      'lead_webhook_key', replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-',''),
      'brand', jsonb_build_object('company','','voice','','audience','','goals','','offerings','')
    )
  ) RETURNING * INTO ws;
  INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES (ws.id, auth.uid(), 'owner');
  RETURN ws;
END; $$;

-- Add an existing user to a workspace by email (owner/admin only)
CREATE OR REPLACE FUNCTION public.add_member_by_email(ws UUID, member_email TEXT, member_role TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid UUID;
BEGIN
  IF NOT public.has_workspace_role(ws, ARRAY['owner','admin']) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF member_role NOT IN ('admin','editor','viewer') THEN RAISE EXCEPTION 'Invalid role'; END IF;
  SELECT id INTO uid FROM public.profiles WHERE lower(email) = lower(member_email);
  IF uid IS NULL THEN RAISE EXCEPTION 'No account with that email yet. Ask them to sign up first.'; END IF;
  INSERT INTO public.workspace_members (workspace_id, user_id, role) VALUES (ws, uid, member_role)
  ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role;
END; $$;

CREATE OR REPLACE FUNCTION public.workspace_member_list(ws UUID)
RETURNS TABLE (user_id UUID, email TEXT, full_name TEXT, role TEXT, joined_at TIMESTAMPTZ)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT m.user_id, p.email, p.full_name, m.role, m.joined_at
  FROM public.workspace_members m JOIN public.profiles p ON p.id = m.user_id
  WHERE m.workspace_id = ws AND public.has_workspace_access(ws)
  ORDER BY m.joined_at;
$$;

-- ---------- Rebuild RLS policies ----------
DO $$ DECLARE r RECORD; BEGIN
  FOR r IN SELECT schemaname, tablename, policyname FROM pg_policies WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

-- profiles
CREATE POLICY profiles_select ON public.profiles FOR SELECT USING (
  id = auth.uid() OR EXISTS (
    SELECT 1 FROM public.workspace_members a JOIN public.workspace_members b ON a.workspace_id = b.workspace_id
    WHERE a.user_id = auth.uid() AND b.user_id = profiles.id));
CREATE POLICY profiles_update ON public.profiles FOR UPDATE USING (id = auth.uid());

-- workspaces
CREATE POLICY ws_select ON public.workspaces FOR SELECT USING (public.has_workspace_access(id));
CREATE POLICY ws_update ON public.workspaces FOR UPDATE USING (public.has_workspace_role(id, ARRAY['owner','admin']));
CREATE POLICY ws_delete ON public.workspaces FOR DELETE USING (public.has_workspace_role(id, ARRAY['owner']));

-- members
CREATE POLICY wm_select ON public.workspace_members FOR SELECT USING (public.has_workspace_access(workspace_id));
CREATE POLICY wm_delete ON public.workspace_members FOR DELETE USING (
  public.has_workspace_role(workspace_id, ARRAY['owner','admin']) AND role <> 'owner');

-- Generic editor-level tables (members read, owner/admin/editor write)
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY[
    'websites','website_pages','website_crawl_jobs','content_items','content_metrics','traffic_metrics',
    'keyword_metrics','search_daily','campaigns','conversions','competitor_websites','ai_analyses',
    'content_ideas','generated_content','content_calendar','reports'
  ] LOOP
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT USING (public.has_workspace_access(workspace_id))', t||'_sel', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (public.has_workspace_role(workspace_id, ARRAY[''owner'',''admin'',''editor'']))', t||'_ins', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE USING (public.has_workspace_role(workspace_id, ARRAY[''owner'',''admin'',''editor'']))', t||'_upd', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE USING (public.has_workspace_role(workspace_id, ARRAY[''owner'',''admin'',''editor'']))', t||'_del', t);
  END LOOP;
END $$;

-- content_versions (scoped through generated_content)
CREATE POLICY cv_sel ON public.content_versions FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.generated_content g WHERE g.id = generated_content_id AND public.has_workspace_access(g.workspace_id)));
CREATE POLICY cv_ins ON public.content_versions FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM public.generated_content g WHERE g.id = generated_content_id
          AND public.has_workspace_role(g.workspace_id, ARRAY['owner','admin','editor'])));

-- integrations: members read non-secret row, owner/admin manage. Tokens live in oauth_tokens (no client policy = service role only).
CREATE POLICY int_sel ON public.integrations FOR SELECT USING (public.has_workspace_access(workspace_id));
CREATE POLICY int_mod ON public.integrations FOR ALL USING (public.has_workspace_role(workspace_id, ARRAY['owner','admin']))
  WITH CHECK (public.has_workspace_role(workspace_id, ARRAY['owner','admin']));

-- read-only trails
CREATE POLICY sync_sel ON public.sync_jobs FOR SELECT USING (public.has_workspace_access(workspace_id));
CREATE POLICY usage_sel ON public.usage_records FOR SELECT USING (public.has_workspace_access(workspace_id));
CREATE POLICY audit_sel ON public.audit_logs FOR SELECT USING (public.has_workspace_role(workspace_id, ARRAY['owner','admin']));
CREATE POLICY notif_sel ON public.notifications FOR SELECT USING (public.has_workspace_access(workspace_id) AND (user_id IS NULL OR user_id = auth.uid()));
CREATE POLICY notif_upd ON public.notifications FOR UPDATE USING (public.has_workspace_access(workspace_id) AND (user_id IS NULL OR user_id = auth.uid()));
-- oauth_tokens: intentionally NO policies (service role only)

GRANT EXECUTE ON FUNCTION public.create_workspace(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_member_by_email(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.workspace_member_list(UUID) TO authenticated;
