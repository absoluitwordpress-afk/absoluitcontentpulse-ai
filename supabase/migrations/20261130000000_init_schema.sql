-- =========================================================================
-- ABSOLUIT CONTENTPULSE AI - FULL PRODUCTION POSTGRESQL SCHEMA & RLS
-- Product: Absoluit ContentPulse AI
-- Tagline: "Turn Your Marketing Data Into Smarter Content Decisions."
-- =========================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. PROFILES (Extends auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT,
    avatar_url TEXT,
    role TEXT DEFAULT 'member' CHECK (role IN ('super_admin', 'admin', 'member')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. WORKSPACES (Multi-tenancy: Individual, Business, Agency)
CREATE TABLE IF NOT EXISTS public.workspaces (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL CHECK (type IN ('individual', 'business', 'agency')),
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    is_demo BOOLEAN DEFAULT FALSE,
    settings JSONB DEFAULT '{"theme": "light", "notifications_enabled": true, "default_currency": "USD"}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. WORKSPACE MEMBERS (Role-Based Access Control)
CREATE TABLE IF NOT EXISTS public.workspace_members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'editor', 'viewer')),
    joined_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, user_id)
);

-- 4. WEBSITES (Discovered and Analyzed Domains)
CREATE TABLE IF NOT EXISTS public.websites (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    domain TEXT NOT NULL,
    base_url TEXT NOT NULL,
    title TEXT,
    cms_type TEXT DEFAULT 'generic' CHECK (cms_type IN ('wordpress', 'react', 'custom_html', 'php', 'generic')),
    status TEXT DEFAULT 'active' CHECK (status IN ('active', 'crawling', 'error', 'paused')),
    sitemap_url TEXT,
    robots_txt_status TEXT DEFAULT 'unknown',
    pages_count INT DEFAULT 0,
    health_score INT DEFAULT 85,
    last_crawled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. WEBSITE PAGES (Discovered URLs & Extracted Content)
CREATE TABLE IF NOT EXISTS public.website_pages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    website_id UUID NOT NULL REFERENCES public.websites(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    url TEXT NOT NULL,
    path TEXT NOT NULL,
    canonical_url TEXT,
    page_type TEXT DEFAULT 'page' CHECK (page_type IN ('blog', 'landing_page', 'service', 'product', 'category', 'page')),
    title TEXT,
    meta_description TEXT,
    h1 TEXT,
    headings JSONB DEFAULT '{"h2": [], "h3": []}'::jsonb,
    content_text TEXT,
    word_count INT DEFAULT 0,
    reading_time_minutes INT DEFAULT 1,
    author TEXT,
    published_date TIMESTAMPTZ,
    modified_date TIMESTAMPTZ,
    categories TEXT[] DEFAULT '{}',
    tags TEXT[] DEFAULT '{}',
    keywords TEXT[] DEFAULT '{}',
    internal_links_count INT DEFAULT 0,
    external_links_count INT DEFAULT 0,
    images JSONB DEFAULT '[]'::jsonb, -- [{url, alt}]
    status_code INT DEFAULT 200,
    seo_score INT DEFAULT 75,
    seo_issues JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(website_id, url)
);

-- 6. WEBSITE CRAWL JOBS
CREATE TABLE IF NOT EXISTS public.website_crawl_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    website_id UUID NOT NULL REFERENCES public.websites(id) ON DELETE CASCADE,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed')),
    pages_discovered INT DEFAULT 0,
    pages_processed INT DEFAULT 0,
    errors JSONB DEFAULT '[]'::jsonb,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. INTEGRATIONS
CREATE TABLE IF NOT EXISTS public.integrations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('wordpress', 'google_analytics_4', 'google_search_console', 'linkedin', 'facebook', 'instagram')),
    status TEXT DEFAULT 'disconnected' CHECK (status IN ('connected', 'disconnected', 'error', 'syncing')),
    account_identifier TEXT,
    property_id TEXT,
    property_name TEXT,
    config JSONB DEFAULT '{}'::jsonb,
    last_synced_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(workspace_id, provider, account_identifier)
);

-- 8. OAUTH TOKENS (Encrypted server-side storage)
CREATE TABLE IF NOT EXISTS public.oauth_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    integration_id UUID NOT NULL REFERENCES public.integrations(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    access_token_encrypted TEXT NOT NULL,
    refresh_token_encrypted TEXT,
    token_expires_at TIMESTAMPTZ,
    scopes TEXT[] DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. CONTENT ITEMS
CREATE TABLE IF NOT EXISTS public.content_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    website_id UUID REFERENCES public.websites(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    slug TEXT,
    platform TEXT NOT NULL CHECK (platform IN ('website', 'blog', 'linkedin', 'facebook', 'instagram')),
    status TEXT DEFAULT 'published' CHECK (status IN ('idea', 'draft', 'scheduled', 'published', 'archived')),
    author TEXT,
    content_body TEXT,
    url TEXT,
    published_at TIMESTAMPTZ,
    scheduled_for TIMESTAMPTZ,
    tags TEXT[] DEFAULT '{}',
    categories TEXT[] DEFAULT '{}',
    overall_score INT DEFAULT 70,
    traffic_score INT DEFAULT 70,
    engagement_score INT DEFAULT 70,
    seo_score INT DEFAULT 70,
    conversion_score INT DEFAULT 70,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. CONTENT METRICS (Snapshot metrics per content item)
CREATE TABLE IF NOT EXISTS public.content_metrics (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    content_item_id UUID NOT NULL REFERENCES public.content_items(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    impressions INT DEFAULT 0,
    views INT DEFAULT 0,
    clicks INT DEFAULT 0,
    engagements INT DEFAULT 0,
    reactions INT DEFAULT 0,
    comments INT DEFAULT 0,
    shares INT DEFAULT 0,
    saves INT DEFAULT 0,
    leads INT DEFAULT 0,
    conversions INT DEFAULT 0,
    bounce_rate NUMERIC(5,2) DEFAULT 0.0,
    avg_time_on_page_seconds INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(content_item_id, date)
);

-- 11. TRAFFIC METRICS (GA4 historical series)
CREATE TABLE IF NOT EXISTS public.traffic_metrics (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    website_id UUID REFERENCES public.websites(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    users INT DEFAULT 0,
    new_users INT DEFAULT 0,
    sessions INT DEFAULT 0,
    engaged_sessions INT DEFAULT 0,
    views INT DEFAULT 0,
    engagement_rate NUMERIC(5,2) DEFAULT 0.0,
    avg_session_duration NUMERIC(8,2) DEFAULT 0.0,
    source TEXT DEFAULT 'direct',
    medium TEXT DEFAULT '(none)',
    device_category TEXT DEFAULT 'desktop',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 12. KEYWORD METRICS (Google Search Console series)
CREATE TABLE IF NOT EXISTS public.keyword_metrics (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    website_id UUID REFERENCES public.websites(id) ON DELETE CASCADE,
    query TEXT NOT NULL,
    page_url TEXT,
    date DATE NOT NULL,
    clicks INT DEFAULT 0,
    impressions INT DEFAULT 0,
    ctr NUMERIC(5,4) DEFAULT 0.0,
    average_position NUMERIC(6,2) DEFAULT 0.0,
    device TEXT DEFAULT 'DESKTOP',
    country TEXT DEFAULT 'US',
    opportunity_type TEXT CHECK (opportunity_type IN ('high_impression_low_ctr', 'growing_trend', 'declining_clicks', 'page_one_striking_distance', 'none')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 13. CAMPAIGNS (Marketing Initiatives)
CREATE TABLE IF NOT EXISTS public.campaigns (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    objective TEXT CHECK (objective IN ('brand_awareness', 'traffic', 'lead_generation', 'conversion')),
    status TEXT DEFAULT 'active' CHECK (status IN ('draft', 'active', 'completed', 'paused')),
    budget NUMERIC(12,2) DEFAULT 0.00,
    spend NUMERIC(12,2) DEFAULT 0.00,
    start_date DATE,
    end_date DATE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 14. CONVERSIONS & LEADS
CREATE TABLE IF NOT EXISTS public.conversions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    content_item_id UUID REFERENCES public.content_items(id) ON DELETE SET NULL,
    page_url TEXT,
    lead_name TEXT,
    lead_email TEXT,
    lead_company TEXT,
    status TEXT DEFAULT 'lead' CHECK (status IN ('lead', 'qualified', 'customer', 'lost')),
    source TEXT,
    campaign_name TEXT,
    value NUMERIC(10,2) DEFAULT 0.00,
    converted_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 15. COMPETITOR WEBSITES
CREATE TABLE IF NOT EXISTS public.competitor_websites (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    domain TEXT NOT NULL,
    base_url TEXT NOT NULL,
    name TEXT,
    estimated_monthly_traffic INT DEFAULT 0,
    top_topics TEXT[] DEFAULT '{}',
    publishing_frequency TEXT DEFAULT 'weekly',
    public_blogs_count INT DEFAULT 0,
    content_gaps JSONB DEFAULT '[]'::jsonb,
    last_analyzed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 16. AI ANALYSES & INTELLIGENCE REPORTS
CREATE TABLE IF NOT EXISTS public.ai_analyses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    analysis_type TEXT NOT NULL CHECK (analysis_type IN ('content_performance', 'seo_audit', 'audience_insights', 'competitor_benchmark', 'lead_attribution')),
    summary TEXT NOT NULL,
    key_findings JSONB DEFAULT '[]'::jsonb,
    successful_topics JSONB DEFAULT '[]'::jsonb,
    content_gaps JSONB DEFAULT '[]'::jsonb,
    metrics_context JSONB DEFAULT '{}'::jsonb,
    confidence_score NUMERIC(4,2) DEFAULT 0.90,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 17. CONTENT IDEAS (AI Recommendations)
CREATE TABLE IF NOT EXISTS public.content_ideas (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    topic TEXT NOT NULL,
    platform TEXT NOT NULL CHECK (platform IN ('blog', 'linkedin', 'facebook', 'instagram')),
    content_type TEXT NOT NULL,
    suggested_keywords TEXT[] DEFAULT '{}',
    target_audience TEXT,
    reasoning TEXT NOT NULL,
    supporting_metrics JSONB DEFAULT '{}'::jsonb,
    expected_objective TEXT,
    confidence_score NUMERIC(4,2) DEFAULT 0.85,
    priority TEXT DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'saved', 'rejected', 'in_progress', 'published')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 18. GENERATED CONTENT (AI Writing Studio)
CREATE TABLE IF NOT EXISTS public.generated_content (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    idea_id UUID REFERENCES public.content_ideas(id) ON DELETE SET NULL,
    platform TEXT NOT NULL CHECK (platform IN ('blog', 'linkedin', 'facebook', 'instagram')),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    meta_title TEXT,
    meta_description TEXT,
    keywords TEXT[] DEFAULT '{}',
    faq JSONB DEFAULT '[]'::jsonb,
    status TEXT DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'approved', 'published')),
    tone TEXT DEFAULT 'authoritative',
    target_audience TEXT,
    word_count INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 19. CONTENT VERSIONS
CREATE TABLE IF NOT EXISTS public.content_versions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    generated_content_id UUID NOT NULL REFERENCES public.generated_content(id) ON DELETE CASCADE,
    version_number INT NOT NULL,
    body TEXT NOT NULL,
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 20. CONTENT CALENDAR
CREATE TABLE IF NOT EXISTS public.content_calendar (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    generated_content_id UUID REFERENCES public.generated_content(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    platform TEXT NOT NULL CHECK (platform IN ('blog', 'linkedin', 'facebook', 'instagram', 'website')),
    scheduled_date DATE NOT NULL,
    scheduled_time TIME DEFAULT '09:00:00',
    status TEXT DEFAULT 'scheduled' CHECK (status IN ('draft', 'scheduled', 'published', 'failed')),
    assigned_to UUID REFERENCES public.profiles(id),
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 21. REPORTS
CREATE TABLE IF NOT EXISTS public.reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    report_type TEXT NOT NULL CHECK (report_type IN ('daily_summary', 'weekly_performance', 'monthly_executive', 'seo_audit', 'social_intelligence', 'lead_attribution')),
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    summary_data JSONB DEFAULT '{}'::jsonb,
    pdf_url TEXT,
    csv_url TEXT,
    created_by UUID REFERENCES public.profiles(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 22. SYNC JOBS
CREATE TABLE IF NOT EXISTS public.sync_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed')),
    records_synced INT DEFAULT 0,
    error_message TEXT,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 23. NOTIFICATIONS
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT DEFAULT 'info' CHECK (type IN ('info', 'success', 'warning', 'error', 'recommendation')),
    is_read BOOLEAN DEFAULT FALSE,
    action_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 24. AUDIT LOGS
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    user_id UUID REFERENCES public.profiles(id),
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT,
    details JSONB DEFAULT '{}'::jsonb,
    ip_address TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 25. USAGE RECORDS (For billing, AI tokens, Crawl limits)
CREATE TABLE IF NOT EXISTS public.usage_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    metric TEXT NOT NULL CHECK (metric IN ('ai_tokens', 'crawled_pages', 'synced_records', 'reports_generated')),
    quantity INT NOT NULL DEFAULT 1,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================================================
-- INDEXES FOR HIGH-PERFORMANCE QUERYING
-- =========================================================================
CREATE INDEX IF NOT EXISTS idx_workspaces_slug ON public.workspaces(slug);
CREATE INDEX IF NOT EXISTS idx_workspace_members_user ON public.workspace_members(user_id);
CREATE INDEX IF NOT EXISTS idx_website_pages_workspace ON public.website_pages(workspace_id);
CREATE INDEX IF NOT EXISTS idx_website_pages_url ON public.website_pages(website_id, url);
CREATE INDEX IF NOT EXISTS idx_content_items_workspace ON public.content_items(workspace_id);
CREATE INDEX IF NOT EXISTS idx_traffic_metrics_date ON public.traffic_metrics(workspace_id, date);
CREATE INDEX IF NOT EXISTS idx_keyword_metrics_query ON public.keyword_metrics(workspace_id, query);
CREATE INDEX IF NOT EXISTS idx_conversions_workspace ON public.conversions(workspace_id);
CREATE INDEX IF NOT EXISTS idx_content_ideas_workspace ON public.content_ideas(workspace_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_workspace ON public.audit_logs(workspace_id);

-- =========================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- =========================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.websites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.website_crawl_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oauth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.traffic_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.keyword_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitor_websites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_ideas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_calendar ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_records ENABLE ROW LEVEL SECURITY;

-- Helper security function: Check membership in workspace
CREATE OR REPLACE FUNCTION public.has_workspace_access(target_workspace_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.workspace_members
        WHERE workspace_id = target_workspace_id
          AND user_id = auth.uid()
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Profiles: Users can read and update their own profile
CREATE POLICY "Users can read own profile" ON public.profiles
    FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON public.profiles
    FOR UPDATE USING (auth.uid() = id);

-- Workspaces: Members can select workspaces they belong to
CREATE POLICY "Members can view their workspaces" ON public.workspaces
    FOR SELECT USING (public.has_workspace_access(id) OR is_demo = TRUE);

CREATE POLICY "Owners can update their workspaces" ON public.workspaces
    FOR UPDATE USING (
        EXISTS (
            SELECT 1 FROM public.workspace_members
            WHERE workspace_id = id AND user_id = auth.uid() AND role IN ('owner', 'admin')
        )
    );

-- Website Pages Policy
CREATE POLICY "Workspace members can access website pages" ON public.website_pages
    FOR ALL USING (public.has_workspace_access(workspace_id));

-- Websites Policy
CREATE POLICY "Workspace members can access websites" ON public.websites
    FOR ALL USING (public.has_workspace_access(workspace_id));

-- Content Items Policy
CREATE POLICY "Workspace members can access content items" ON public.content_items
    FOR ALL USING (public.has_workspace_access(workspace_id));

-- Content Ideas Policy
CREATE POLICY "Workspace members can access content ideas" ON public.content_ideas
    FOR ALL USING (public.has_workspace_access(workspace_id));

-- AI Analyses Policy
CREATE POLICY "Workspace members can access AI analyses" ON public.ai_analyses
    FOR ALL USING (public.has_workspace_access(workspace_id));

-- Generated Content Policy
CREATE POLICY "Workspace members can access generated content" ON public.generated_content
    FOR ALL USING (public.has_workspace_access(workspace_id));

-- Content Calendar Policy
CREATE POLICY "Workspace members can access calendar" ON public.content_calendar
    FOR ALL USING (public.has_workspace_access(workspace_id));

-- Conversions Policy
CREATE POLICY "Workspace members can access conversions" ON public.conversions
    FOR ALL USING (public.has_workspace_access(workspace_id));

-- Competitors Policy
CREATE POLICY "Workspace members can access competitors" ON public.competitor_websites
    FOR ALL USING (public.has_workspace_access(workspace_id));

-- Reports Policy
CREATE POLICY "Workspace members can access reports" ON public.reports
    FOR ALL USING (public.has_workspace_access(workspace_id));

-- Integrations Policy (No token leaks to viewers)
CREATE POLICY "Workspace admins can manage integrations" ON public.integrations
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.workspace_members
            WHERE workspace_id = integrations.workspace_id AND user_id = auth.uid() AND role IN ('owner', 'admin')
        )
    );
