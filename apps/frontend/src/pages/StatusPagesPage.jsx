import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  Radio,
  ShieldCheck,
  Trash2,
  Wrench,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { ConfirmationDialog } from '../components/ConfirmationDialog.jsx';
import {
  addWebsiteToStatusPage,
  createMaintenance,
  createStatusPage,
  deleteMaintenance,
  deleteStatusPage,
  fetchMaintenances,
  fetchStatusPages,
  publishStatusPage,
  removeWebsiteFromStatusPage,
  reorderStatusPageWebsites,
  unpublishStatusPage,
  updateMaintenance,
  verifyCustomDomain,
} from '../services/statusPageService.js';
import { fetchWebsites } from '../services/websiteService.js';
import { extractApiError } from '../services/authService.js';

export function StatusPagesPage() {
  const [pages, setPages] = useState([]);
  const [websites, setWebsites] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [maintenances, setMaintenances] = useState([]);

  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Create form state
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [customDomain, setCustomDomain] = useState('');
  const [creating, setCreating] = useState(false);

  // Add service state
  const [addWebsiteId, setAddWebsiteId] = useState('');
  const [displayName, setDisplayName] = useState('');

  // Maintenance form state
  const [maintTitle, setMaintTitle] = useState('');
  const [maintDesc, setMaintDesc] = useState('');
  const [maintStart, setMaintStart] = useState('');
  const [maintEnd, setMaintEnd] = useState('');

  const [verifyingDomain, setVerifyingDomain] = useState(false);
  const [deletingPage, setDeletingPage] = useState(null);

  const selectedPage = pages.find((p) => p.id === selectedId) || pages[0] || null;

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pageItems, siteRes] = await Promise.all([
        fetchStatusPages(),
        fetchWebsites({ page: 1, limit: 50 }),
      ]);
      setPages(pageItems);
      setWebsites(siteRes.items || []);
      if (pageItems.length > 0) {
        setSelectedId((prev) =>
          prev && pageItems.some((p) => p.id === prev) ? prev : pageItems[0].id
        );
      } else {
        setSelectedId(null);
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to load status pages.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedPage) {
      setMaintenances([]);
      return;
    }
    fetchMaintenances(selectedPage.id)
      .then(setMaintenances)
      .catch(() => setMaintenances([]));
  }, [selectedPage?.id]);

  async function handleCreatePage(event) {
    event.preventDefault();
    setCreating(true);
    setError('');
    setNotice('');
    try {
      const created = await createStatusPage({
        name: name.trim(),
        ...(slug.trim() ? { slug: slug.trim() } : {}),
        description: description.trim(),
        ...(customDomain.trim() ? { customDomain: customDomain.trim() } : {}),
      });
      setName('');
      setSlug('');
      setDescription('');
      setCustomDomain('');
      setShowCreate(false);
      setNotice(`Status page "${created.name}" created.`);
      await loadAll();
      setSelectedId(created.id);
    } catch (err) {
      setError(extractApiError(err, 'Failed to create status page.'));
    } finally {
      setCreating(false);
    }
  }

  async function handleTogglePublish(page) {
    setError('');
    try {
      const updated = page.isPublished
        ? await unpublishStatusPage(page.id)
        : await publishStatusPage(page.id);
      setPages((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setNotice(
        updated.isPublished ? 'Status page is now live publicly.' : 'Status page unpublished.'
      );
    } catch (err) {
      setError(extractApiError(err, 'Failed to update publishing state.'));
    }
  }

  async function handleCopyUrl(pageSlug) {
    const publicUrl = `${window.location.origin}/status/${pageSlug}`;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setNotice(`Copied public URL: ${publicUrl}`);
    } catch {
      setNotice(`Public URL: ${publicUrl}`);
    }
  }

  async function handleAddWebsite(event) {
    event.preventDefault();
    if (!selectedPage || !addWebsiteId) return;
    setError('');
    try {
      const updated = await addWebsiteToStatusPage(selectedPage.id, {
        websiteId: addWebsiteId,
        ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
      });
      setPages((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setAddWebsiteId('');
      setDisplayName('');
      setNotice('Website added to status page.');
    } catch (err) {
      setError(extractApiError(err, 'Failed to attach website.'));
    }
  }

  async function handleRemoveWebsite(websiteId) {
    if (!selectedPage) return;
    setError('');
    try {
      const updated = await removeWebsiteFromStatusPage(selectedPage.id, websiteId);
      setPages((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setNotice('Website removed from status page.');
    } catch (err) {
      setError(extractApiError(err, 'Failed to remove website.'));
    }
  }

  async function handleMoveService(index, direction) {
    if (!selectedPage) return;
    const services = [...selectedPage.services];
    const target = index + direction;
    if (target < 0 || target >= services.length) return;
    [services[index], services[target]] = [services[target], services[index]];

    try {
      const updated = await reorderStatusPageWebsites(
        selectedPage.id,
        services.map((s) => s.websiteId)
      );
      setPages((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    } catch (err) {
      setError(extractApiError(err, 'Failed to reorder services.'));
    }
  }

  async function handleVerifyDomain() {
    if (!selectedPage) return;
    setVerifyingDomain(true);
    setError('');
    try {
      const updated = await verifyCustomDomain(selectedPage.id);
      setPages((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setNotice('Custom domain verified via DNS TXT record.');
    } catch (err) {
      setError(extractApiError(err, 'Domain DNS verification failed.'));
    } finally {
      setVerifyingDomain(false);
    }
  }

  async function handleCreateMaintenance(event) {
    event.preventDefault();
    if (!selectedPage || !maintTitle.trim() || !maintStart || !maintEnd) return;
    setError('');
    try {
      await createMaintenance(selectedPage.id, {
        title: maintTitle.trim(),
        description: maintDesc.trim(),
        scheduledStartAt: new Date(maintStart).toISOString(),
        scheduledEndAt: new Date(maintEnd).toISOString(),
      });
      setMaintTitle('');
      setMaintDesc('');
      setMaintStart('');
      setMaintEnd('');
      setNotice('Maintenance announcement scheduled.');
      setMaintenances(await fetchMaintenances(selectedPage.id));
    } catch (err) {
      setError(extractApiError(err, 'Failed to create maintenance announcement.'));
    }
  }

  async function handleMaintenanceStatus(maintId, status) {
    if (!selectedPage) return;
    try {
      await updateMaintenance(selectedPage.id, maintId, { status });
      setMaintenances(await fetchMaintenances(selectedPage.id));
    } catch (err) {
      setError(extractApiError(err, 'Failed to update maintenance status.'));
    }
  }

  async function handleDeleteMaintenance(maintId) {
    if (!selectedPage) return;
    try {
      await deleteMaintenance(selectedPage.id, maintId);
      setMaintenances(await fetchMaintenances(selectedPage.id));
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete maintenance announcement.'));
    }
  }

  async function handleConfirmDeletePage() {
    if (!deletingPage) return;
    try {
      await deleteStatusPage(deletingPage.id);
      setDeletingPage(null);
      setNotice('Status page deleted.');
      await loadAll();
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete status page.'));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Status Pages"
        description="Publish real-time uptime, incident updates, and maintenance schedules for your customers."
        actions={
          <button
            type="button"
            onClick={() => setShowCreate((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-4 py-2 text-sm font-medium text-white shadow-md shadow-brand-500/25 hover:from-brand-600 hover:to-brand-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Status Page
          </button>
        }
      />

      {notice && (
        <div
          role="status"
          className="glass-card flex items-center gap-2 rounded-2xl border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="glass-card flex items-center gap-2 rounded-2xl border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {showCreate && (
        <form onSubmit={handleCreatePage} className="glass-card rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-ink-primary">Create Public Status Page</h2>
          <div className="grid gap-3.5 sm:grid-cols-2">
            <input
              type="text"
              required
              placeholder="Page Name (e.g. Acme Cloud Status)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="glass-subtle rounded-xl px-3.5 py-2 text-sm text-ink-primary"
            />
            <input
              type="text"
              placeholder="Custom Slug (optional, e.g. acme-cloud)"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className="glass-subtle rounded-xl px-3.5 py-2 font-mono text-sm text-ink-primary"
            />
            <input
              type="text"
              placeholder="Short public description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="glass-subtle rounded-xl px-3.5 py-2 text-sm text-ink-primary"
            />
            <input
              type="text"
              placeholder="Custom Domain (optional, e.g. status.acme.com)"
              value={customDomain}
              onChange={(e) => setCustomDomain(e.target.value)}
              className="glass-subtle rounded-xl px-3.5 py-2 font-mono text-sm text-ink-primary"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="glass-pill rounded-xl px-4 py-2 text-xs font-semibold text-ink-primary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-4 py-2 text-xs font-semibold text-white"
            >
              {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create Status Page
            </button>
          </div>
        </form>
      )}

      {!loading && pages.length === 0 ? (
        <section className="glass-card rounded-2xl">
          <EmptyState
            icon={Radio}
            title="No status pages created yet"
            description="Create a public status page to share live availability, incident updates, and scheduled maintenance with your users."
            action={
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-4 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Create Your First Status Page
              </button>
            }
          />
        </section>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <aside className="space-y-2.5 lg:col-span-4">
            {pages.map((p) => {
              const active = selectedPage?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedId(p.id)}
                  className={`w-full rounded-2xl p-4 text-left transition-all ${
                    active
                      ? 'glass-card ring-2 ring-brand-500/40'
                      : 'glass-subtle hover:bg-surface-hover/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-ink-primary">{p.name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        p.isPublished
                          ? 'bg-emerald-500/15 text-emerald-700'
                          : 'bg-slate-500/15 text-ink-muted'
                      }`}
                    >
                      {p.isPublished ? 'Published' : 'Draft'}
                    </span>
                  </div>
                  <p className="mt-1 truncate font-mono text-[11px] text-ink-muted">/status/{p.slug}</p>
                </button>
              );
            })}
          </aside>

          {selectedPage && (
            <div className="space-y-6 lg:col-span-8">
              <section className="glass-card rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-ink-primary">{selectedPage.name}</h2>
                    <p className="font-mono text-xs text-ink-muted">/status/{selectedPage.slug}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyUrl(selectedPage.slug)}
                      className="glass-pill inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium text-ink-primary"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy URL
                    </button>
                    {selectedPage.isPublished && (
                      <a
                        href={`/status/${selectedPage.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="glass-pill inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium text-brand-600"
                      >
                        Preview
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleTogglePublish(selectedPage)}
                      className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white ${
                        selectedPage.isPublished ? 'bg-amber-600' : 'bg-emerald-600'
                      }`}
                    >
                      {selectedPage.isPublished ? 'Unpublish' : 'Publish'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingPage(selectedPage)}
                      aria-label="Delete status page"
                      className="glass-pill rounded-xl p-1.5 text-rose-600 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {selectedPage.dnsVerification && (
                  <div className="glass-subtle rounded-xl p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-primary">
                        <Globe className="h-4 w-4 text-brand-600" aria-hidden="true" />
                        Custom Domain: {selectedPage.dnsVerification.domain}
                      </span>
                      {selectedPage.dnsVerification.verified ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          Verified
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleVerifyDomain}
                          disabled={verifyingDomain}
                          className="rounded-lg bg-brand-500 px-3 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                        >
                          {verifyingDomain ? 'Verifying DNS...' : 'Verify TXT Record'}
                        </button>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-ink-muted break-all">
                      TXT {selectedPage.dnsVerification.recordHost} &rarr;{' '}
                      {selectedPage.dnsVerification.recordValue}
                    </p>
                  </div>
                )}
              </section>

              <section className="glass-card rounded-2xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-ink-primary">Monitored Services</h3>
                <form onSubmit={handleAddWebsite} className="flex flex-wrap gap-2">
                  <select
                    value={addWebsiteId}
                    onChange={(e) => setAddWebsiteId(e.target.value)}
                    className="glass-subtle flex-1 min-w-[180px] rounded-xl px-3 py-2 text-xs text-ink-primary"
                  >
                    <option value="">Select a monitored website...</option>
                    {websites.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Public display name (optional)"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="glass-subtle flex-1 min-w-[160px] rounded-xl px-3 py-2 text-xs text-ink-primary"
                  />
                  <button
                    type="submit"
                    disabled={!addWebsiteId}
                    className="rounded-xl bg-brand-500 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    Add Service
                  </button>
                </form>

                {selectedPage.services.length === 0 ? (
                  <p className="text-xs text-ink-muted">No services added yet.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {selectedPage.services.map((svc, idx) => (
                      <li key={svc.websiteId} className="flex items-center justify-between py-2.5">
                        <div>
                          <p className="text-xs font-semibold text-ink-primary">{svc.displayName}</p>
                          <p className="text-[11px] text-ink-muted">Order #{idx + 1}</p>
                        </div>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveService(idx, -1)}
                            disabled={idx === 0}
                            aria-label="Move up"
                            className="glass-pill rounded-lg p-1 text-ink-secondary disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveService(idx, 1)}
                            disabled={idx === selectedPage.services.length - 1}
                            aria-label="Move down"
                            className="glass-pill rounded-lg p-1 text-ink-secondary disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveWebsite(svc.websiteId)}
                            aria-label="Remove service"
                            className="glass-pill rounded-lg p-1 text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="glass-card rounded-2xl p-5 space-y-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
                  <Wrench className="h-4 w-4 text-sky-600" aria-hidden="true" />
                  Maintenance Announcements
                </h3>

                <form onSubmit={handleCreateMaintenance} className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    placeholder="Maintenance title"
                    value={maintTitle}
                    onChange={(e) => setMaintTitle(e.target.value)}
                    className="glass-subtle rounded-xl px-3 py-2 text-xs text-ink-primary"
                  />
                  <input
                    type="text"
                    placeholder="Public description"
                    value={maintDesc}
                    onChange={(e) => setMaintDesc(e.target.value)}
                    className="glass-subtle rounded-xl px-3 py-2 text-xs text-ink-primary"
                  />
                  <input
                    type="datetime-local"
                    required
                    value={maintStart}
                    onChange={(e) => setMaintStart(e.target.value)}
                    className="glass-subtle rounded-xl px-3 py-2 text-xs text-ink-primary"
                  />
                  <input
                    type="datetime-local"
                    required
                    value={maintEnd}
                    onChange={(e) => setMaintEnd(e.target.value)}
                    className="glass-subtle rounded-xl px-3 py-2 text-xs text-ink-primary"
                  />
                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      className="rounded-xl bg-brand-500 px-3.5 py-2 text-xs font-semibold text-white"
                    >
                      Schedule Maintenance
                    </button>
                  </div>
                </form>

                {maintenances.length > 0 && (
                  <ul className="divide-y divide-line">
                    {maintenances.map((m) => (
                      <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div>
                          <p className="text-xs font-semibold text-ink-primary">{m.title}</p>
                          <p className="text-[11px] text-ink-muted">{m.status}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`Status for ${m.title}`}
                            value={m.status}
                            onChange={(e) => handleMaintenanceStatus(m.id, e.target.value)}
                            className="glass-subtle rounded-lg px-2 py-1 text-[11px] text-ink-primary"
                          >
                            <option value="SCHEDULED">Scheduled</option>
                            <option value="IN_PROGRESS">In Progress</option>
                            <option value="COMPLETED">Completed</option>
                            <option value="CANCELLED">Cancelled</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleDeleteMaintenance(m.id)}
                            aria-label="Delete maintenance"
                            className="glass-pill rounded-lg p-1 text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(deletingPage)}
        title="Delete status page?"
        description={
          deletingPage
            ? `Are you sure you want to delete "${deletingPage.name}" (/status/${deletingPage.slug})?`
            : ''
        }
        confirmLabel="Delete Status Page"
        destructive
        onConfirm={handleConfirmDeletePage}
        onCancel={() => setDeletingPage(null)}
      />
    </div>
  );
}
