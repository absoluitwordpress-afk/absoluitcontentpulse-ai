export type WorkspaceType = 'individual' | 'business' | 'agency';
export type UserRole = 'owner' | 'admin' | 'editor' | 'viewer';
export type PlatformType = 'website' | 'blog' | 'linkedin' | 'facebook' | 'instagram';
export type IntegrationProvider = 'wordpress' | 'google_analytics_4' | 'google_search_console' | 'linkedin' | 'facebook' | 'instagram';

export interface BrandContext {
  company: string;
  voice: string;
  audience: string;
  goals: string;
  offerings: string;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  type: WorkspaceType;
  settings: { lead_webhook_key?: string; brand?: BrandContext; default_currency?: string };
  created_at: string;
}

export interface Website {
  id: string;
  workspace_id: string;
  domain: string;
  base_url: string;
  title: string | null;
  cms_type: string;
  status: 'active' | 'crawling' | 'error' | 'paused';
  sitemap_url: string | null;
  robots_txt_status: string;
  pages_count: number;
  health_score: number;
  last_crawled_at: string | null;
}

export interface SeoIssue {
  issue: string;
  severity: 'critical' | 'warning' | 'info';
  explanation: string;
  fix: string;
}

export interface WebsitePage {
  id: string;
  website_id: string;
  url: string;
  path: string;
  page_type: 'blog' | 'landing_page' | 'service' | 'product' | 'category' | 'page';
  title: string;
  meta_description: string | null;
  h1: string | null;
  headings: { h2: string[]; h3: string[] };
  content_text: string | null;
  word_count: number;
  reading_time_minutes: number;
  author: string | null;
  published_date: string | null;
  keywords: string[];
  internal_links_count: number;
  external_links_count: number;
  images: Array<{ url: string; alt: string }>;
  status_code: number;
  seo_score: number;
  seo_issues: SeoIssue[];
}

export interface CrawlJob {
  id: string;
  website_id: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  pages_discovered: number;
  pages_processed: number;
  errors: Array<{ url: string; error: string }>;
  created_at: string;
}

export interface ContentItem {
  id: string;
  title: string;
  platform: PlatformType;
  status: 'idea' | 'draft' | 'scheduled' | 'published' | 'archived';
  url: string | null;
  published_at: string | null;
  overall_score: number | null;
  traffic_score: number | null;
  engagement_score: number | null;
  seo_score: number | null;
  conversion_score: number | null;
  // derived
  views: number;
  conversions: number;
  leads: number;
}

export interface TrafficDay {
  date: string;
  users: number;
  new_users: number;
  sessions: number;
  views: number;
}

export interface SearchDay {
  date: string;
  clicks: number;
  impressions: number;
}

export interface KeywordMetric {
  id: string;
  query: string;
  page_url: string | null;
  clicks: number;
  impressions: number;
  ctr: number;
  average_position: number;
  opportunity_type: 'high_impression_low_ctr' | 'growing_trend' | 'declining_clicks' | 'page_one_striking_distance' | 'none' | null;
}

export interface AIContentIdea {
  id: string;
  title: string;
  topic: string;
  platform: 'blog' | 'linkedin' | 'facebook' | 'instagram';
  content_type: string;
  suggested_keywords: string[];
  target_audience: string | null;
  reasoning: string;
  supporting_metrics: { reference_page?: string; impressions?: number; position?: number; ctr?: number; note?: string };
  expected_objective: string | null;
  confidence_score: number;
  priority: 'low' | 'medium' | 'high';
  status: 'pending' | 'saved' | 'rejected' | 'in_progress' | 'published';
  created_at: string;
}

export interface GeneratedContent {
  id: string;
  idea_id: string | null;
  platform: 'blog' | 'linkedin' | 'facebook' | 'instagram';
  title: string;
  body: string;
  meta_title: string | null;
  meta_description: string | null;
  keywords: string[];
  faq: Array<{ question: string; answer: string }>;
  status: 'draft' | 'review' | 'approved' | 'published';
  tone: string | null;
  target_audience: string | null;
  word_count: number;
  created_at: string;
}

export interface Integration {
  id: string;
  provider: IntegrationProvider;
  status: 'connected' | 'disconnected' | 'error' | 'syncing';
  account_identifier: string;
  property_id: string | null;
  property_name: string | null;
  config: Record<string, unknown>;
  last_synced_at: string | null;
}

export interface CompetitorWebsite {
  id: string;
  domain: string;
  base_url: string;
  name: string | null;
  top_topics: string[];
  publishing_frequency: string;
  public_blogs_count: number;
  content_gaps: Array<{ topic: string; why: string }>;
  last_analyzed_at: string | null;
}

export interface LeadConversion {
  id: string;
  content_item_id: string | null;
  page_url: string | null;
  lead_name: string | null;
  lead_email: string | null;
  lead_company: string | null;
  status: 'lead' | 'qualified' | 'customer' | 'lost';
  source: string | null;
  campaign_name: string | null;
  value: number;
  converted_at: string;
}

export interface CalendarEntry {
  id: string;
  generated_content_id: string | null;
  title: string;
  platform: 'blog' | 'linkedin' | 'facebook' | 'instagram' | 'website';
  scheduled_date: string;
  scheduled_time: string | null;
  status: 'draft' | 'scheduled' | 'published' | 'failed';
  notes: string | null;
}

export interface Member {
  user_id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  joined_at: string;
}
