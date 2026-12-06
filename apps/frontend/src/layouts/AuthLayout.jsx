import { Activity } from 'lucide-react';
import { Link } from 'react-router-dom';

export function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10 sm:px-6">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link to="/login" className="inline-flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-sky-500 text-white shadow-lg shadow-brand-500/25">
              <Activity className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold tracking-tight text-ink-primary">
              PulseWatch
            </span>
          </Link>
          <h1 className="mt-5 text-2xl font-semibold tracking-tight text-ink-primary">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-ink-secondary">{subtitle}</p>}
        </div>

        <div className="glass-card rounded-2xl p-6 sm:p-7">{children}</div>

        {footer && <div className="text-center text-sm text-ink-secondary">{footer}</div>}
      </div>
    </div>
  );
}
