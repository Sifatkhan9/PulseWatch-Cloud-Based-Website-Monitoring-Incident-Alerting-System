import { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from '../components/Sidebar.jsx';
import { Header } from '../components/Header.jsx';
import { useSystemHealth } from '../hooks/useSystemHealth.js';

export function DashboardLayout() {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const { health, loading: healthLoading, refresh: refreshHealth } = useSystemHealth();

  useEffect(() => {
    if (!mobileSidebarOpen) return undefined;

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setMobileSidebarOpen(false);
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileSidebarOpen]);

  return (
    <div className="min-h-screen text-ink-primary">
      <Sidebar mobileOpen={mobileSidebarOpen} onClose={() => setMobileSidebarOpen(false)} />

      <div className="flex min-h-screen flex-col lg:pl-64">
        <Header
          onOpenSidebar={() => setMobileSidebarOpen(true)}
          sidebarOpen={mobileSidebarOpen}
          health={health}
          healthLoading={healthLoading}
          onRefreshHealth={refreshHealth}
        />

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <Outlet context={{ health, healthLoading, refreshHealth }} />
          </div>
        </main>
      </div>
    </div>
  );
}
