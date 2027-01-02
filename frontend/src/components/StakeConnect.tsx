import { useRef, useState } from 'react';
import clsx from 'clsx';
import { useSetStakeToken, useStakeLogin, useStakeStatus } from '../hooks/useHoldings';
import { errorMessage } from '../utils/errors';

function tokenAge(savedAt?: string | null) {
  if (!savedAt) return null;
  const saved = new Date(savedAt);
  if (Number.isNaN(saved.getTime())) return null;
  const days = Math.max(0, Math.floor((Date.now() - saved.getTime()) / 86_400_000));
  return days === 0 ? 'saved today' : `saved ${days} day${days === 1 ? '' : 's'} ago`;
}

export default function StakeConnect() {
  const status = useStakeStatus();
  const tokenMutation = useSetStakeToken();
  const loginMutation = useStakeLogin();
  const [token, setToken] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpPrompted, setOtpPrompted] = useState(false);
  const otpInputRef = useRef<HTMLInputElement>(null);

  const connected = status.data?.configured ?? false;
  const lastSync = status.data?.last_sync;
  const tokenState = status.data?.token_state ?? 'none';
  const age = tokenAge(status.data?.token_saved_at);
  const statusCopy = {
    none: connected ? 'Stake connected' : 'Stake not connected',
    ok: 'Stake connected',
    expiring_soon: 'Token expires soon - re-connect',
    expired: 'Token expired - re-connect',
  }[tokenState];
  const dotClass = {
    none: connected ? 'bg-emerald-400' : 'bg-slate-500',
    ok: 'bg-emerald-400',
    expiring_soon: 'bg-amber-400',
    expired: 'bg-red-400',
  }[tokenState];

  const clearLoginFields = () => {
    setUsername('');
    setPassword('');
    setOtp('');
    setOtpPrompted(false);
  };

  const handleLoginSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!username.trim() || !password) return;
    const submittedOtp = otp.trim();
    loginMutation.mutate(
      { username: username.trim(), password, otp: submittedOtp || undefined },
      {
        // Keep the credentials on failure: for 2FA accounts the first (no-OTP)
        // attempt is what triggers Stake to send the code, so the user only
        // needs to add the code and resubmit — not retype everything.
        onSuccess: clearLoginFields,
        onError: () => {
          setOtp('');
          if (!submittedOtp) {
            setOtpPrompted(true);
            otpInputRef.current?.focus();
          }
        },
      },
    );
  };

  const handleTokenSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = token.trim();
    if (!trimmed) return;
    tokenMutation.mutate(trimmed, { onSuccess: () => setToken('') });
  };

  return (
    <div className="space-y-4 text-sm text-[var(--text-primary)]">
      <div className="flex flex-wrap items-center gap-2">
        <span className={clsx('h-2.5 w-2.5 rounded-full', dotClass)} />
        <span className="font-medium text-[var(--text-primary)]">{statusCopy}</span>
        {connected && lastSync ? (
          <span className="text-xs text-[var(--text-secondary)]">
            Last sync {new Date(lastSync).toLocaleString('en-AU')}
          </span>
        ) : null}
        {age ? <span className="text-xs text-[var(--text-secondary)]">{age}</span> : null}
      </div>

      <form
        onSubmit={handleLoginSubmit}
        className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--canvas)] p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label htmlFor="stake-username" className="block text-xs font-medium text-[var(--text-secondary)]">
            Username
            <input
              id="stake-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="apple-input mt-1 w-full rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:ring-1 focus:ring-sky-500"
            />
          </label>
          <label htmlFor="stake-password" className="block text-xs font-medium text-[var(--text-secondary)]">
            Password
            <input
              id="stake-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="apple-input mt-1 w-full rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:ring-1 focus:ring-sky-500"
            />
          </label>
        </div>
        {otpPrompted ? (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
            If your credentials are correct and 2FA is enabled, Stake has just sent you a code. Enter it below and
            connect again.
          </p>
        ) : null}
        <label htmlFor="stake-otp" className="block text-xs font-medium text-[var(--text-secondary)]">
          2FA code - required if your account has 2FA enabled
          <input
            id="stake-otp"
            ref={otpInputRef}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={otp}
            onChange={(event) => setOtp(event.target.value)}
            className="apple-input mt-1 w-full rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:ring-1 focus:ring-sky-500"
          />
        </label>
        <button
          type="submit"
          disabled={loginMutation.isPending || !username.trim() || !password}
          className="apple-btn-primary rounded-full px-4 py-2 text-sm font-medium transition-colors focus:outline-hidden focus:ring-1 focus:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loginMutation.isPending ? 'Connecting...' : connected ? 'Re-connect' : 'Connect'}
        </button>
        {loginMutation.isSuccess ? (
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Stake connected.</p>
        ) : null}
        {loginMutation.error ? (
          <p role="alert" className="text-xs text-red-700 dark:text-red-300">
            {errorMessage(loginMutation.error)}
          </p>
        ) : null}
      </form>

      <details className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--canvas)] p-4 text-xs text-[var(--text-secondary)]">
        <summary className="cursor-pointer font-medium text-[var(--text-primary)]">
          Or paste a session token manually
        </summary>
        <ol className="mt-2.5 list-decimal space-y-1 pl-4 leading-relaxed">
          <li>
            Log in at <span className="font-medium text-[var(--text-primary)]">trading.hellostake.com</span> in your
            browser.
          </li>
          <li>
            Open DevTools (F12) → <span className="font-medium text-[var(--text-primary)]">Network</span> tab, then
            click around the app.
          </li>
          <li>
            Click any request to{' '}
            <span className="font-medium text-[var(--text-primary)]">api2.prd.hellostake.com</span> and find the{' '}
            <span className="font-medium text-[var(--text-primary)]">Stake-Session-Token</span> request header.
          </li>
          <li>Copy its value and paste it below. Tokens last ~30 days.</li>
        </ol>
        <p className="mt-2">
          Stake sync is optional — your manually added holdings and watchlist work without it.
        </p>
        <form onSubmit={handleTokenSubmit} className="mt-3 space-y-2.5">
          <label htmlFor="stake-token" className="block text-xs font-medium text-[var(--text-secondary)]">
            Stake-Session-Token
          </label>
          <input
            id="stake-token"
            type="password"
            autoComplete="off"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="Paste token here"
            className="apple-input w-full rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:ring-1 focus:ring-sky-500"
          />
          <button
            type="submit"
            disabled={tokenMutation.isPending || !token.trim()}
            className="apple-btn-primary rounded-full px-4 py-2 text-sm font-medium transition-colors focus:outline-hidden focus:ring-1 focus:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {tokenMutation.isPending ? 'Validating...' : connected ? 'Update token' : 'Connect'}
          </button>
          {tokenMutation.isSuccess ? (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Token saved and validated.</p>
          ) : null}
          {tokenMutation.error ? (
            <p role="alert" className="text-xs text-red-700 dark:text-red-300">
              {errorMessage(tokenMutation.error)}
            </p>
          ) : null}
        </form>
      </details>
    </div>
  );
}
