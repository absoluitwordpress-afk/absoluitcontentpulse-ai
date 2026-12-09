import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Sidebar } from './components/Sidebar';
import { Navbar } from './components/Navbar';
import { Spinner, ErrorBanner } from './components/ui';
import { Login, SetupScreen } from './pages/Login';
import { useAuth } from './context/AuthContext';
import { useApp } from './context/AppContext';
import { isConfigured } from './lib/supabase';
import { Dashboard } from './pages/Dashboard';
import { WebsiteAnalyzer } from './pages/WebsiteAnalyzer';
import { AIRecommendations } from './pages/AIRecommendations';
import { AIBlogWriter } from './pages/AIBlogWriter';
import { SEOOpportunities } from './pages/SEOOpportunities';
import { IntegrationsHub } from './pages/IntegrationsHub';
import { CompetitorResearch } from './pages/CompetitorResearch';
import { LeadAttribution } from './pages/LeadAttribution';
import { ReportsPage } from './pages/ReportsPage';
import { ContentCalendar } from './pages/ContentCalendar';
import { ContentHub } from './pages/ContentHub';
import { SocialMediaStudio } from './pages/SocialMediaStudio';
import { TeamPage, SettingsPage } from './pages/Management';

const Shell: React.FC = () => {
  const { loading, error, currentWorkspace } = useApp();
  if (loading) return <div className="h-screen flex items-center justify-center"><Spinner label="Loading your workspace…" /></div>;
  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden font-sans">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Navbar />
        <main className="flex-1 overflow-y-auto p-6 custom-scrollbar">
          <div className="mb-4"><ErrorBanner message={error} /></div>
          {!currentWorkspace ? (
            <ErrorBanner message="No workspace found for your account. If you just signed up, make sure the production migration (20261202000000) was applied in Supabase, then sign out and in again." />
          ) : (
            <Routes>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/websites" element={<WebsiteAnalyzer />} />
              <Route path="/content" element={<ContentHub />} />
              <Route path="/seo" element={<SEOOpportunities />} />
              <Route path="/intelligence" element={<AIRecommendations />} />
              <Route path="/content-studio/blog" element={<AIBlogWriter />} />
              <Route path="/content-studio/social" element={<SocialMediaStudio />} />
              <Route path="/calendar" element={<ContentCalendar />} />
              <Route path="/competitors" element={<CompetitorResearch />} />
              <Route path="/leads" element={<LeadAttribution />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/integrations" element={<IntegrationsHub />} />
              <Route path="/integrations/callback" element={<IntegrationsHub />} />
              <Route path="/team" element={<TeamPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          )}
        </main>
      </div>
    </div>
  );
};

export const App: React.FC = () => {
  const { session, loading, recovering } = useAuth();
  if (!isConfigured) return <SetupScreen />;
  if (loading) return <div className="h-screen flex items-center justify-center"><Spinner /></div>;
  if (!session || recovering) return <Login />;
  return <Shell />;
};
