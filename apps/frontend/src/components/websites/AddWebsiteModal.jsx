import { useEffect, useId, useRef, useState } from 'react';
import { Globe, X } from 'lucide-react';
import { WebsiteForm } from './WebsiteForm.jsx';
import { createWebsite } from '../../services/websiteService.js';
import { extractApiError } from '../../services/authService.js';

export function AddWebsiteModal({ open, onClose, onCreated }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      setServerError('');
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  async function handleSubmit(payload) {
    setServerError('');
    setSubmitting(true);
    try {
      const website = await createWebsite(payload);
      onCreated(website);
      onClose();
    } catch (error) {
      setServerError(extractApiError(error, 'Failed to add website. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!submitting) onClose();
      }}
    >
      <div className="glass-card rounded-2xl p-6 text-ink-primary shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-sky-500 text-white shadow-md shadow-brand-500/20">
              <Globe className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 id={titleId} className="text-base font-semibold text-ink-primary">
                Add Website
              </h1>
              <p className="text-xs text-ink-muted">
                Register a public website or API endpoint for monitoring.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close modal"
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-hover hover:text-ink-primary disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-5">
          {open && (
            <WebsiteForm
              mode="create"
              submitting={submitting}
              serverError={serverError}
              onSubmit={handleSubmit}
              onCancel={onClose}
            />
          )}
        </div>
      </div>
    </dialog>
  );
}
