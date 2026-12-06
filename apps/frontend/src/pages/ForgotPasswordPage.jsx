import { Link } from 'react-router-dom';
import { ArrowLeft, MailQuestion } from 'lucide-react';
import { AuthLayout } from '../layouts/AuthLayout.jsx';

export function ForgotPasswordPage() {
  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Email-based password recovery is scheduled for an upcoming phase."
      footer={
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 font-semibold text-brand-600 hover:text-brand-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to sign in
        </Link>
      }
    >
      <div className="flex flex-col items-center text-center py-2">
        <div className="glass-subtle flex h-12 w-12 items-center justify-center rounded-2xl text-brand-600">
          <MailQuestion className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-sm font-semibold text-ink-primary">
          Password reset emails coming soon
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-ink-muted">
          Transactional email delivery and one-time reset tokens will be enabled in a future phase.
          If you are already signed in, you can update your password anytime from{' '}
          <span className="font-medium text-ink-secondary">Settings &rarr; Account Security</span>.
        </p>

        <Link
          to="/login"
          className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-brand-500/25 hover:from-brand-600 hover:to-brand-700 transition-all"
        >
          Return to Sign in
        </Link>
      </div>
    </AuthLayout>
  );
}
