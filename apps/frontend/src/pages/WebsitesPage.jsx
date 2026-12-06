import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Plus, X } from 'lucide-react';
import { PageHeader } from '../components/PageHeader.jsx';
import { WebsiteStats } from '../components/websites/WebsiteStats.jsx';
import { WebsiteFilters } from '../components/websites/WebsiteFilters.jsx';
import { WebsiteTable } from '../components/websites/WebsiteTable.jsx';
import { AddWebsiteModal } from '../components/websites/AddWebsiteModal.jsx';
import { EditWebsiteModal } from '../components/websites/EditWebsiteModal.jsx';
import { ConfirmationDialog } from '../components/ConfirmationDialog.jsx';
import {
  deleteWebsite,
  fetchWebsites,
  fetchWebsiteStats,
  pauseWebsite,
  resumeWebsite,
  runWebsiteHealthCheck,
} from '../services/websiteService.js';
import { extractApiError } from '../services/authService.js';

const PAGE_SIZE = 10;

export function WebsitesPage() {
  const [websites, setWebsites] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [stats, setStats] = useState(null);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingStats, setLoadingStats] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingWebsite, setEditingWebsite] = useState(null);
  const [deletingWebsite, setDeletingWebsite] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [checkingId, setCheckingId] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    try {
      const data = await fetchWebsiteStats();
      setStats(data);
    } catch {
      // List error banner handles connectivity diagnostics
    } finally {
      setLoadingStats(false);
    }
  }, []);

  const loadWebsites = useCallback(async () => {
    setLoadingList(true);
    setError('');
    try {
      const data = await fetchWebsites({
        page,
        limit: PAGE_SIZE,
        search: debouncedSearch || undefined,
        active: activeFilter,
        status: statusFilter,
        sort,
      });
      setWebsites(data.items || []);
      setPagination(data.pagination || null);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load websites.'));
    } finally {
      setLoadingList(false);
    }
  }, [page, debouncedSearch, activeFilter, statusFilter, sort]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    loadWebsites();
  }, [loadWebsites]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadWebsites(), loadStats()]);
  }, [loadWebsites, loadStats]);

  function handleFilterSelect(nextActive, nextStatus) {
    setActiveFilter(nextActive);
    setStatusFilter(nextStatus);
    setPage(1);
  }

  function handleClearFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setActiveFilter('all');
    setStatusFilter('all');
    setSort('newest');
    setPage(1);
  }

  async function handleCreated(website) {
    setNotice(`"${website.name}" added to your monitored websites.`);
    setPage(1);
    await refreshAll();
  }

  async function handleUpdated(website) {
    setNotice(`"${website.name}" configuration updated.`);
    await refreshAll();
  }

  async function handleCheckNow(website) {
    setCheckingId(website.id);
    setError('');
    setNotice('');
    try {
      const result = await runWebsiteHealthCheck(website.id);
      await refreshAll();

      if (result.status === 'UP') {
        setNotice(
          `"${website.name}" is UP (HTTP ${result.statusCode}, ${result.responseTime} ms).`
        );
      } else {
        const reason = result.errorMessage || result.errorType || 'Health check failed';
        setError(
          `"${website.name}" is DOWN (${result.statusCode ? `HTTP ${result.statusCode}, ` : ''}${result.responseTime} ms) — ${reason}`
        );
      }
    } catch (err) {
      setError(extractApiError(err, `Failed to check "${website.name}".`));
    } finally {
      setCheckingId(null);
    }
  }

  async function handleToggleActive(website) {
    setBusyId(website.id);
    setError('');
    try {
      if (website.isActive) {
        await pauseWebsite(website.id);
        setNotice(`Monitoring paused for "${website.name}".`);
      } else {
        await resumeWebsite(website.id);
        setNotice(`Monitoring resumed for "${website.name}".`);
      }
      await refreshAll();
    } catch (err) {
      setError(extractApiError(err, 'Failed to update monitoring state.'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingWebsite) return;
    setDeleting(true);
    setError('');
    try {
      const deletedName = deletingWebsite.name;
      await deleteWebsite(deletingWebsite.id);
      setDeletingWebsite(null);
      setNotice(`"${deletedName}" was deleted.`);
      if (websites.length === 1 && page > 1) {
        setPage((prev) => prev - 1);
      } else {
        await refreshAll();
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete website.'));
    } finally {
      setDeleting(false);
    }
  }

  const hasActiveFilters =
    Boolean(debouncedSearch) || activeFilter !== 'all' || statusFilter !== 'all';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Websites"
        description="Manage and monitor your websites and APIs."
        actions={
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-4 py-2 text-sm font-medium text-white shadow-md shadow-brand-500/25 hover:from-brand-600 hover:to-brand-700 transition-all"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Website
          </button>
        }
      />

      {notice && (
        <div
          role="status"
          className="glass-card flex items-center justify-between gap-3 rounded-2xl border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice('')}
            aria-label="Dismiss notification"
            className="rounded-md p-1 hover:bg-emerald-500/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="glass-card flex items-center justify-between gap-3 rounded-2xl border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError('')}
            aria-label="Dismiss error"
            className="rounded-md p-1 hover:bg-rose-500/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <WebsiteStats stats={stats} loading={loadingStats} />

      <WebsiteFilters
        search={searchInput}
        onSearchChange={setSearchInput}
        activeFilter={activeFilter}
        statusFilter={statusFilter}
        onFilterSelect={handleFilterSelect}
        sort={sort}
        onSortChange={(nextSort) => {
          setSort(nextSort);
          setPage(1);
        }}
      />

      <WebsiteTable
        websites={websites}
        loading={loadingList}
        pagination={pagination}
        hasActiveFilters={hasActiveFilters}
        busyId={busyId}
        checkingId={checkingId}
        onPageChange={setPage}
        onAddClick={() => setAddModalOpen(true)}
        onClearFilters={handleClearFilters}
        onCheckNow={handleCheckNow}
        onEdit={(site) => setEditingWebsite(site)}
        onToggleActive={handleToggleActive}
        onDelete={(site) => setDeletingWebsite(site)}
      />

      <AddWebsiteModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onCreated={handleCreated}
      />

      <EditWebsiteModal
        website={editingWebsite}
        onClose={() => setEditingWebsite(null)}
        onUpdated={handleUpdated}
      />

      <ConfirmationDialog
        open={Boolean(deletingWebsite)}
        title="Delete website monitor?"
        description={
          deletingWebsite
            ? `Are you sure you want to delete "${deletingWebsite.name}" (${deletingWebsite.url})? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete Website"
        cancelLabel="Cancel"
        destructive
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingWebsite(null)}
      />
    </div>
  );
}
