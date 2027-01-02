import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { fetchAuthStatus, login, setup, type AuthStatus } from '../api/auth';
import { errorMessage } from '../utils/errors';
import ThemeToggle from './ThemeToggle';

function AuthCard({ mode, onAuthenticated }: { mode: 'setup' | 'login'; onAuthenticated: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const isSetup = mode === 'setup';

  const setupProblem = (candidate: string): string | null => {
    if (candidate.length < 12) return 'Password must be at least 12 characters.';
    if (!/\d/.test(candidate)) return 'Password must include at least one number.';
    if (!/[^a-zA-Z0-9]/.test(candidate)) return 'Password must include at least one special character.';
    return null;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSetup) {
      const problem = setupProblem(password);
      if (problem) {
        setError(problem);
        return;
      }
      if (password !== confirm) {
        setError('Passwords do not match.');
        return;
      }
    }
    setPending(true);
    setError('');
    try {
      await (isSetup ? setup(password) : login(password));
      onAuthenticated();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setPending(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-[var(--canvas)] px-4 text-[var(--text-primary)]">
      <div className="absolute right-5 top-5">
        <ThemeToggle />
      </div>
      <form onSubmit={submit} className="apple-card w-full max-w-md space-y-5 rounded-3xl p-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            {isSetup ? 'Secure your dashboard' : 'Stake Dashboard'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            {isSetup
              ? 'Choose the admin password used to protect your financial dashboard. At least 12 characters, including a number and a special character.'
              : 'Enter your admin password to continue.'}
          </p>
        </div>
        <label className="block text-sm font-medium text-[var(--text-primary)]">
          Password
          <input
            autoFocus
            type="password"
            autoComplete={isSetup ? 'new-password' : 'current-password'}
            minLength={isSetup ? 12 : undefined}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="apple-input mt-2 w-full rounded-xl px-3.5 py-2.5 text-sm outline-hidden focus:outline-hidden focus:ring-1 focus:ring-sky-500"
          />
        </label>
        {isSetup ? (
          <label className="block text-sm font-medium text-[var(--text-primary)]">
            Confirm password
            <input
              type="password"
              autoComplete="new-password"
              minLength={12}
              required
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              className="apple-input mt-2 w-full rounded-xl px-3.5 py-2.5 text-sm outline-hidden focus:outline-hidden focus:ring-1 focus:ring-sky-500"
            />
          </label>
        ) : null}
        {error ? (
          <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        ) : null}
        <button
          disabled={pending}
          className="apple-btn-primary w-full rounded-full px-4 py-2.5 text-sm font-semibold transition-colors focus:outline-hidden focus:ring-1 focus:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? 'Please wait...' : isSetup ? 'Complete setup' : 'Log in'}
        </button>
      </form>
    </main>
  );
}

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus | 'loading'>('loading');
  const queryClient = useQueryClient();

  useEffect(() => {
    fetchAuthStatus().then(setStatus).catch(() => setStatus('unauthenticated'));
    const unauthenticated = () => {
      queryClient.clear();
      setStatus('unauthenticated');
    };
    window.addEventListener('stake-auth-required', unauthenticated);
    return () => window.removeEventListener('stake-auth-required', unauthenticated);
  }, [queryClient]);

  if (status === 'loading') return <main className="min-h-screen bg-[var(--canvas)]" />;
  if (status === 'setup_required') return <AuthCard mode="setup" onAuthenticated={() => setStatus('authenticated')} />;
  if (status === 'unauthenticated') return <AuthCard mode="login" onAuthenticated={() => setStatus('authenticated')} />;
  return <>{children}</>;
}
