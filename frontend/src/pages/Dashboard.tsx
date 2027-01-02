import { useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { useMemo, useState } from 'react';
import FeedCard from '../components/FeedCard';
import ManageAssets from '../components/ManageAssets';
import MarketStatusBadge from '../components/MarketStatusBadge';
import Modal from '../components/Modal';
import RefreshControls from '../components/RefreshControls';
import SettingsPanel from '../components/SettingsPanel';
import StakeConnect from '../components/StakeConnect';
import ThemeToggle from '../components/ThemeToggle';
import { useHoldings, useStakeStatus, useSyncStake, useUsage, useVersion, useWatchlist } from '../hooks/useHoldings';
import type { Exchange, FeedAsset, MarketTab } from '../types';
import { logout } from '../api/auth';
import { errorMessage } from '../utils/errors';

const marketTabs: { label: string; value: MarketTab }[] = [
  { label: 'ASX', value: 'ASX' },
  { label: 'S&P / US', value: 'NYSE' },
  { label: 'All', value: 'ALL' },
];

const kindTabs = ['Holdings', 'Watchlist', 'All'] as const;
type KindTab = (typeof kindTabs)[number];

export default function Dashboard() {
  const [market, setMarket] = useState<MarketTab>('ALL');
  const [kind, setKind] = useState<KindTab>('All');
  const [modal, setModal] = useState<'manage' | 'stake' | null>(null);
  const exchange = market === 'ALL' ? undefined : (market as Exchange);
  const holdings = useHoldings(exchange);
  const watchlist = useWatchlist(exchange);
  const usage = useUsage();
  const sync = useSyncStake();
  const stakeStatus = useStakeStatus();
  const version = useVersion();
  const [stakeBannerDismissed, setStakeBannerDismissed] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const tokenState = stakeStatus.data?.token_state;
  const showStakeBanner = !stakeBannerDismissed && (tokenState === 'expired' || tokenState === 'expiring_soon');

  const handleLogout = () => {
    setLogoutError(null);
    logout()
      .then(() => {
        // Don't keep portfolio data in memory after logging out.
        queryClient.clear();
        window.dispatchEvent(new Event('stake-auth-required'));
      })
      .catch((error) => setLogoutError(errorMessage(error, 'Log out failed')));
  };

  const assets = useMemo<FeedAsset[]>(() => {
    const holdingAssets = (holdings.data ?? []).map((item) => ({
      ticker: item.ticker,
      exchange: item.exchange,
      kind: 'holding' as const,
      quantity: item.quantity,
      avg_cost: item.avg_cost,
      source: item.source,
    }));
    const holdingKeys = new Set(holdingAssets.map((item) => `${item.ticker}:${item.exchange}`));
    const watchlistAssets = (watchlist.data ?? [])
      .filter((item) => !holdingKeys.has(`${item.ticker}:${item.exchange}`))
      .map((item) => ({ ticker: item.ticker, exchange: item.exchange, kind: 'watchlist' as const, source: item.source }));
    if (kind === 'Holdings') return holdingAssets;
    if (kind === 'Watchlist') return watchlistAssets;
    return [...holdingAssets, ...watchlistAssets].sort((a, b) => a.ticker.localeCompare(b.ticker));
  }, [holdings.data, kind, watchlist.data]);

  return (
    <main className="min-h-screen bg-[var(--canvas)] text-[var(--text-primary)]">
      <header className="apple-chrome sticky top-0 z-30">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3.5 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              Stake Dashboard
            </h1>
            <div className="flex flex-wrap items-center gap-1.5">
              <MarketStatusBadge exchange="ASX" />
              <MarketStatusBadge exchange="NYSE" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setModal('manage')}
              className="apple-btn-secondary rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors focus:outline-hidden focus:ring-1 focus:ring-sky-500"
            >
              Manage
            </button>
            <button
              type="button"
              onClick={() => setModal('stake')}
              className="apple-btn-secondary rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors focus:outline-hidden focus:ring-1 focus:ring-sky-500"
            >
              Connect Stake
            </button>
            <button
              type="button"
              onClick={() => sync.mutate()}
              disabled={sync.isPending}
              className="apple-btn-primary rounded-full px-4 py-1.5 text-sm font-medium transition-colors focus:outline-hidden focus:ring-1 focus:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sync.isPending ? 'Syncing...' : 'Sync'}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-full px-3 py-1.5 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-secondary)] hover:text-[var(--text-primary)] focus:outline-hidden focus:ring-1 focus:ring-sky-500"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {sync.isError || logoutError ? (
          <div
            role="alert"
            className="mb-5 flex items-center gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
          >
            <span aria-hidden="true">!</span>
            <span>{logoutError ?? `Sync failed: ${errorMessage(sync.error)}`}</span>
          </div>
        ) : null}

        {showStakeBanner ? (
          <div
            className={clsx(
              'mb-5 flex flex-col gap-3 rounded-2xl border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between',
              tokenState === 'expired'
                ? 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-200'
                : 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200',
            )}
          >
            <span>
              {tokenState === 'expired'
                ? 'Stake token expired - holdings are no longer syncing. Re-connect via Connect Stake.'
                : 'Stake token expires soon - holdings may stop syncing. Re-connect via Connect Stake.'}
            </span>
            <button
              type="button"
              onClick={() => setStakeBannerDismissed(true)}
              className="self-start rounded-full border border-current px-3 py-1 text-xs font-medium text-current transition-colors hover:bg-black/5 dark:hover:bg-white/10 sm:self-auto"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        <section
          aria-label="Filters and refresh controls"
          className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="apple-segmented inline-flex rounded-full p-1">
              {marketTabs.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setMarket(tab.value)}
                  aria-pressed={market === tab.value}
                  className={clsx(
                    'rounded-full px-3.5 py-1 text-sm font-medium transition-all focus:outline-hidden focus:ring-1 focus:ring-sky-500',
                    market === tab.value
                      ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="apple-segmented inline-flex rounded-full p-1">
              {kindTabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setKind(tab)}
                  aria-pressed={kind === tab}
                  className={clsx(
                    'rounded-full px-3.5 py-1 text-sm font-medium transition-all focus:outline-hidden focus:ring-1 focus:ring-sky-500',
                    kind === tab
                      ? 'bg-[var(--surface)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                  )}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <SettingsPanel />
            <RefreshControls />
            <span className="apple-tile tabular-nums rounded-full border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)]">
              API Usage: {usage.data?.fmp?.today ?? 0}
            </span>
          </div>
        </section>

        <section className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {assets.map((asset) => (
            <FeedCard key={`${asset.ticker}:${asset.exchange}:${asset.kind}`} asset={asset} />
          ))}
        </section>

        {!assets.length ? (
          <div className="apple-card mt-10 rounded-2xl p-10 text-center text-sm text-[var(--text-secondary)]">
            Nothing tracked yet. Use{' '}
            <span className="font-semibold text-[var(--text-primary)]">Manage</span> to add holdings or watchlist
            tickers, or <span className="font-semibold text-[var(--text-primary)]">Connect Stake</span> to sync
            automatically.
          </div>
        ) : null}

        {(holdings.isError || watchlist.isError) && (
          <div
            role="alert"
            className="mt-6 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
          >
            Unable to load portfolio data from the backend.
          </div>
        )}

        <footer className="mt-12 border-t border-[var(--border-subtle)] pt-5 text-center text-xs text-[var(--text-secondary)]">
          Stake Dashboard{version.data ? ` v${version.data}` : ''}
        </footer>
      </div>

      {modal === 'manage' ? (
        <Modal title="Manage assets" onClose={() => setModal(null)}>
          <ManageAssets />
        </Modal>
      ) : null}
      {modal === 'stake' ? (
        <Modal title="Connect Stake" onClose={() => setModal(null)}>
          <StakeConnect />
        </Modal>
      ) : null}
    </main>
  );
}
