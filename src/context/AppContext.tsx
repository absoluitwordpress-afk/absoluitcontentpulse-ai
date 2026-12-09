import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';
import type {
  AIContentIdea, CalendarEntry, CompetitorWebsite, ContentItem, CrawlJob, GeneratedContent, Integration,
  KeywordMetric, LeadConversion, SearchDay, TrafficDay, UserRole, Website, WebsitePage, Workspace,
} from '../types';

interface AppContextType {
  loading: boolean;
  error: string | null;
  workspaces: Workspace[];
  currentWorkspace: Workspace | null;
  setWorkspace: (id: string) => void;
  createWorkspace: (name: string, type: Workspace['type']) => Promise<void>;
  role: UserRole;
  canEdit: boolean;
  isAdmin: boolean;
  websites: Website[];
  activeWebsite: Website | null;
  setActiveWebsite: (id: string) => void;
  pages: WebsitePage[];
  crawlJob: CrawlJob | null;
  contentItems: ContentItem[];
  trafficDays: TrafficDay[];
  searchDays: SearchDay[];
  keywords: KeywordMetric[];
  aiIdeas: AIContentIdea[];
  generated: GeneratedContent[];
  integrations: Integration[];
  competitors: CompetitorWebsite[];
  leads: LeadConversion[];
  calendar: CalendarEntry[];
  refresh: () => Promise<void>;
  hasGoogleData: boolean;
}

const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
  del: (k: string) => { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } },
};

const Ctx = createContext<AppContextType | undefined>(undefined);

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, max = 10000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [wsId, setWsId] = useState<string | null>(() => store.get('cp_ws'));
  const [role, setRole] = useState<UserRole>('viewer');
  const [websites, setWebsites] = useState<Website[]>([]);
  const [siteId, setSiteId] = useState<string | null>(() => store.get('cp_site'));
  const [pages, setPages] = useState<WebsitePage[]>([]);
  const [crawlJob, setCrawlJob] = useState<CrawlJob | null>(null);
  const [items, setItems] = useState<any[]>([]);
  const [metricsByItem, setMetricsByItem] = useState<Record<string, { views: number; conversions: number }>>({});
  const [trafficDays, setTrafficDays] = useState<TrafficDay[]>([]);
  const [searchDays, setSearchDays] = useState<SearchDay[]>([]);
  const [keywords, setKeywords] = useState<KeywordMetric[]>([]);
  const [aiIdeas, setAiIdeas] = useState<AIContentIdea[]>([]);
  const [generated, setGenerated] = useState<GeneratedContent[]>([]);
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [competitors, setCompetitors] = useState<CompetitorWebsite[]>([]);
  const [leads, setLeads] = useState<LeadConversion[]>([]);
  const [calendar, setCalendar] = useState<CalendarEntry[]>([]);
  const poll = useRef<number | undefined>(undefined);

  const currentWorkspace = useMemo(() => workspaces.find((w) => w.id === wsId) || workspaces[0] || null, [workspaces, wsId]);
  const activeWebsite = useMemo(() => websites.find((w) => w.id === siteId) || websites[0] || null, [websites, siteId]);

  const loadWorkspaces = useCallback(async () => {
    if (!user) return;
    const { data, error: e } = await supabase.from('workspaces').select('*').order('created_at');
    if (e) throw new Error(e.message);
    setWorkspaces((data || []) as Workspace[]);
  }, [user]);

  const loadWorkspaceData = useCallback(async () => {
    if (!user || !currentWorkspace) return;
    const w = currentWorkspace.id;
    const q = <T,>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>) => p.then((r) => { if (r.error) throw new Error(r.error.message); return r.data as T; });
    const [sites, ideas, gen, ints, comps, lds, cal, its, mem] = await Promise.all([
      q(supabase.from('websites').select('*').eq('workspace_id', w).order('created_at')),
      q(supabase.from('content_ideas').select('*').eq('workspace_id', w).order('created_at', { ascending: false }).limit(100)),
      q(supabase.from('generated_content').select('*').eq('workspace_id', w).order('created_at', { ascending: false }).limit(100)),
      q(supabase.from('integrations').select('*').eq('workspace_id', w)),
      q(supabase.from('competitor_websites').select('*').eq('workspace_id', w).order('created_at', { ascending: false })),
      q(supabase.from('conversions').select('*').eq('workspace_id', w).order('converted_at', { ascending: false }).limit(1000)),
      q(supabase.from('content_calendar').select('*').eq('workspace_id', w).order('scheduled_date')),
      q(supabase.from('content_items').select('*').eq('workspace_id', w).order('overall_score', { ascending: false, nullsFirst: false }).limit(1000)),
      q(supabase.from('workspace_members').select('role').eq('workspace_id', w).eq('user_id', user.id).maybeSingle()),
    ]);
    setWebsites((sites || []) as Website[]);
    setAiIdeas((ideas || []) as AIContentIdea[]);
    setGenerated((gen || []) as GeneratedContent[]);
    setIntegrations((ints || []) as Integration[]);
    setCompetitors((comps || []) as CompetitorWebsite[]);
    setLeads(((lds || []) as any[]).map((l) => ({ ...l, value: Number(l.value) })) as LeadConversion[]);
    setCalendar((cal || []) as CalendarEntry[]);
    setItems(its || []);
    setRole(((mem as { role?: UserRole } | null)?.role || 'viewer') as UserRole);

    const since = new Date(Date.now() - 35 * 86400000).toISOString().slice(0, 10);
    const cm = await fetchAll<any>((f, t) => supabase.from('content_metrics').select('content_item_id,views,conversions').eq('workspace_id', w).gte('date', since).range(f, t));
    const agg: Record<string, { views: number; conversions: number }> = {};
    for (const m of cm) {
      const a = (agg[m.content_item_id] ||= { views: 0, conversions: 0 });
      a.views += m.views; a.conversions += m.conversions;
    }
    setMetricsByItem(agg);
  }, [user, currentWorkspace]);

  const loadSiteData = useCallback(async () => {
    if (!activeWebsite) { setPages([]); setTrafficDays([]); setSearchDays([]); setKeywords([]); setCrawlJob(null); return; }
    const id = activeWebsite.id;
    const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
    const [pg, traffic, sd, kw, job] = await Promise.all([
      fetchAll<any>((f, t) => supabase.from('website_pages').select('id,website_id,url,path,page_type,title,meta_description,h1,headings,content_text,word_count,reading_time_minutes,author,published_date,keywords,internal_links_count,external_links_count,images,status_code,seo_score,seo_issues').eq('website_id', id).order('seo_score', { ascending: true }).range(f, t), 5000),
      fetchAll<any>((f, t) => supabase.from('traffic_metrics').select('date,users,new_users,sessions,views').eq('website_id', id).gte('date', since).range(f, t), 20000),
      fetchAll<any>((f, t) => supabase.from('search_daily').select('date,clicks,impressions').eq('website_id', id).gte('date', since).order('date').range(f, t)),
      fetchAll<any>((f, t) => supabase.from('keyword_metrics').select('id,query,page_url,clicks,impressions,ctr,average_position,opportunity_type').eq('website_id', id).order('impressions', { ascending: false }).range(f, t), 5000),
      supabase.from('website_crawl_jobs').select('*').eq('website_id', id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    setPages(pg as WebsitePage[]);
    const byDate = new Map<string, TrafficDay>();
    for (const r of traffic) {
      const d = byDate.get(r.date) || { date: r.date, users: 0, new_users: 0, sessions: 0, views: 0 };
      d.users += r.users; d.new_users += r.new_users; d.sessions += r.sessions; d.views += r.views;
      byDate.set(r.date, d);
    }
    setTrafficDays([...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)));
    setSearchDays(sd as SearchDay[]);
    setKeywords((kw as any[]).map((k) => ({ ...k, ctr: Number(k.ctr), average_position: Number(k.average_position) })) as KeywordMetric[]);
    setCrawlJob((job.data as CrawlJob) || null);
  }, [activeWebsite]);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      await loadWorkspaces();
      await loadWorkspaceData();
      await loadSiteData();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [loadWorkspaces, loadWorkspaceData, loadSiteData]);

  // initial + workspace switch
  useEffect(() => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    loadWorkspaces().catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, [user, loadWorkspaces]);

  useEffect(() => {
    if (!currentWorkspace) return;
    loadWorkspaceData().catch((e) => setError(e.message));
  }, [currentWorkspace?.id, loadWorkspaceData]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadSiteData().catch((e) => setError(e.message));
  }, [activeWebsite?.id, loadSiteData]); // eslint-disable-line react-hooks/exhaustive-deps

  // Poll while a crawl is in progress
  useEffect(() => {
    window.clearInterval(poll.current);
    if (crawlJob && (crawlJob.status === 'pending' || crawlJob.status === 'running')) {
      poll.current = window.setInterval(async () => {
        await loadSiteData();
        await loadWorkspaceData();
      }, 4000);
    }
    return () => window.clearInterval(poll.current);
  }, [crawlJob?.id, crawlJob?.status, loadSiteData, loadWorkspaceData]);

  const contentItems: ContentItem[] = useMemo(() => {
    return items.map((i) => {
      const m = metricsByItem[i.id] || { views: 0, conversions: 0 };
      const leadCount = leads.filter((l) => l.content_item_id === i.id || (i.url && l.page_url && l.page_url === i.url)).length;
      return { ...i, views: m.views, conversions: m.conversions, leads: leadCount } as ContentItem;
    });
  }, [items, metricsByItem, leads]);

  const value: AppContextType = {
    loading, error, workspaces, currentWorkspace,
    setWorkspace: (id) => { store.set('cp_ws', id); setWsId(id); setSiteId(null); store.del('cp_site'); },
    createWorkspace: async (name, type) => {
      const { data, error: e } = await supabase.rpc('create_workspace', { ws_name: name, ws_type: type });
      if (e) throw new Error(e.message);
      await loadWorkspaces();
      store.set('cp_ws', (data as Workspace).id);
      setWsId((data as Workspace).id);
    },
    role, canEdit: role !== 'viewer', isAdmin: role === 'owner' || role === 'admin',
    websites, activeWebsite,
    setActiveWebsite: (id) => { store.set('cp_site', id); setSiteId(id); },
    pages, crawlJob, contentItems, trafficDays, searchDays, keywords, aiIdeas, generated, integrations, competitors, leads, calendar,
    refresh,
    hasGoogleData: trafficDays.length > 0 || searchDays.length > 0,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
};

export const useApp = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp must be used within an AppProvider');
  return c;
};
