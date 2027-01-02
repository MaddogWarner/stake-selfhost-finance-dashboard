import clsx from 'clsx';
import { useFundamentals } from '../hooks/useFundamentals';
import { useNews } from '../hooks/useNews';
import { usePrices } from '../hooks/usePrices';
import type { FeedAsset } from '../types';
import NewsItem from './NewsItem';
import PriceChart from './PriceChart';
import SignalBadge from './SignalBadge';

function formatMoney(value: number | null | undefined, currency: string | null | undefined) {
  if (value === null || value === undefined) return '-';
  return new Intl.NumberFormat('en-AU', { style: 'currency', currency: currency || 'AUD', maximumFractionDigits: 2 }).format(value);
}

function formatPe(value: number | string | null | undefined) {
  if (value === null || value === undefined) return '-';
  const num = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(num)) return '-';
  return num.toFixed(2);
}

function formatMarketCap(value: number | null | undefined) {
  if (!value) return '-';
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  return value.toLocaleString('en-AU');
}

export default function FeedCard({ asset }: { asset: FeedAsset }) {
  const price = usePrices(asset.ticker, asset.exchange);
  const fundamentals = useFundamentals(asset.ticker, asset.exchange);
  const news = useNews(asset.ticker, asset.exchange);

  const quote = price.data;
  const profile = fundamentals.data;
  const change = quote?.day_change ?? 0;
  const changePositive = change >= 0;
  const history = quote?.history ?? [];
  const closes = history.map((point) => point.close).filter((value): value is number => typeof value === 'number');
  const week52High = quote?.week52_high ?? null;
  const week52Low = quote?.week52_low ?? null;
  const movingAverage50 = quote?.moving_average_50 ?? null;
  const latest = quote?.price ?? closes[closes.length - 1] ?? null;

  return (
    <article className="apple-card flex flex-col justify-between rounded-2xl p-5 shadow-xs">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">{asset.ticker}</h2>
              <span
                className={clsx(
                  'rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide',
                  asset.exchange === 'ASX'
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'bg-sky-500/12 text-sky-700 dark:text-sky-300',
                )}
              >
                {asset.exchange}
              </span>
            </div>
            <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-secondary)]">
              {profile?.name ?? (fundamentals.isError ? 'Company profile unavailable' : 'Company profile pending')}
            </p>
          </div>
          <span className="apple-tile shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            {asset.kind === 'holding' ? 'Holding' : 'Watchlist'}
          </span>
        </div>

        <div className="mt-4 flex items-end justify-between gap-3">
          <div>
            <div className="tabular-nums text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
              {formatMoney(latest, quote?.currency)}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <span
                className={clsx(
                  'tabular-nums inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold',
                  changePositive
                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'bg-red-500/12 text-red-700 dark:text-red-300',
                )}
              >
                <span aria-hidden="true">{changePositive ? '▲' : '▼'}</span>
                <span>
                  {formatMoney(quote?.day_change, quote?.currency)} ({quote?.day_change_pct?.toFixed(2) ?? '-'}%)
                </span>
              </span>
            </div>
            {price.isError ? <p className="mt-1 text-xs text-[var(--text-secondary)]">Price unavailable.</p> : null}
          </div>
          {profile?.sector ? (
            <span className="apple-tile max-w-[9rem] truncate rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
              {profile.sector}
            </span>
          ) : null}
        </div>

        <div className="mt-4">
          <PriceChart data={history} />
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
          <div className="apple-tile rounded-xl p-2.5">
            <div className="text-[11px] font-medium text-[var(--text-secondary)]">P/E</div>
            <div className="tabular-nums mt-0.5 font-semibold text-[var(--text-primary)]">
              {formatPe(profile?.pe_ratio)}
            </div>
          </div>
          <div className="apple-tile rounded-xl p-2.5">
            <div className="text-[11px] font-medium text-[var(--text-secondary)]">Market Cap</div>
            <div className="tabular-nums mt-0.5 font-semibold text-[var(--text-primary)]">
              {formatMarketCap(profile?.market_cap)}
            </div>
          </div>
          <div className="apple-tile rounded-xl p-2.5">
            <div className="text-[11px] font-medium text-[var(--text-secondary)]">52W Range</div>
            <div className="tabular-nums mt-0.5 truncate font-semibold text-[var(--text-primary)]">
              {week52Low && week52High ? `${week52Low.toFixed(2)}–${week52High.toFixed(2)}` : '-'}
            </div>
          </div>
        </div>

        {(latest && week52High && latest >= week52High * 0.98) ||
        (latest && week52Low && latest <= week52Low * 1.02) ||
        (latest && movingAverage50) ? (
          <div className="mt-3.5 flex flex-wrap gap-1.5">
            {latest && week52High && latest >= week52High * 0.98 ? <SignalBadge label="Near 52W High" tone="good" /> : null}
            {latest && week52Low && latest <= week52Low * 1.02 ? <SignalBadge label="Near 52W Low" tone="bad" /> : null}
            {latest && movingAverage50 ? (
              latest >= movingAverage50 ? (
                <SignalBadge label="Above 50MA" tone="good" />
              ) : (
                <SignalBadge label="Below 50MA" tone="bad" />
              )
            ) : null}
          </div>
        ) : null}

        <div className="mt-4 space-y-1.5">
          {(news.data ?? []).slice(0, 2).map((item) => (
            <NewsItem key={`${item.url ?? item.headline}`} item={item} />
          ))}
          {news.isError ? <p className="text-xs text-[var(--text-secondary)]">News unavailable.</p> : null}
        </div>
      </div>

      <div className="tabular-nums mt-4 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
        {asset.kind === 'holding'
          ? `Holding: ${asset.quantity} shares @ ${asset.avg_cost ?? '-'} avg`
          : 'Watchlist'}
      </div>
    </article>
  );
}
