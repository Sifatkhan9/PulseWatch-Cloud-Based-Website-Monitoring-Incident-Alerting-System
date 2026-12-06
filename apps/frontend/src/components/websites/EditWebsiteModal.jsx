import { useEffect, useId, useRef, useState } from 'react';
import { Pencil, X } from 'lucide-react';
import { WebsiteForm } from './WebsiteForm.jsx';
import { updateWebsite } from '../../services/websiteService.js';
import { extractApiError } from '../../services/authService.js';

export function EditWebsiteModal({ website, onClose, onUpdated }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');

  const open = Boolean(website);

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
    if (!website) return;
    setServerError('');
    setSubmitting(true);
    try {
      const updated = await updateWebsite(website.id, payload);
      onUpdated(updated);
      onClose();
    } catch (error) {
      setServerError(extractApiError(error, 'Failed to update website. Please try again.'));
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
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/15 text-brand-600 ring-1 ring-inset ring-brand-500/20">
              <Pencil className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <h1 id={titleId} className="text-base font-semibold text-ink-primary">
                Edit Website
              </h1>
              <p className="text-xs text-ink-muted">
                Update URL, monitoring cadence, timeout, or expected status codes.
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
          {website && (
            <WebsiteForm
              mode="edit"
              initialValues={website}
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
