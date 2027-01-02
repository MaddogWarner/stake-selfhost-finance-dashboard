import { useState } from 'react';
import {
  useAddWatchlist,
  useCreateHolding,
  useDeleteHolding,
  useHoldings,
  useRemoveWatchlist,
  useUpdateHolding,
  useWatchlist,
} from '../hooks/useHoldings';
import type { Exchange } from '../types';
import { errorMessage } from '../utils/errors';

const EXCHANGES: Exchange[] = ['ASX', 'NYSE'];

const inputClass =
  'apple-input rounded-xl px-3 py-1.5 text-sm focus:outline-hidden focus:ring-1 focus:ring-sky-500 disabled:opacity-50';
const sourceBadge = (source: string) =>
  source === 'stake'
    ? 'rounded-full bg-sky-500/12 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300'
    : 'apple-tile rounded-full px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]';

export default function ManageAssets() {
  const holdings = useHoldings();
  const watchlist = useWatchlist();
  const createHolding = useCreateHolding();
  const updateHolding = useUpdateHolding();
  const deleteHolding = useDeleteHolding();
  const addWatchlist = useAddWatchlist();
  const removeWatchlist = useRemoveWatchlist();

  const [editingId, setEditingId] = useState<number | null>(null);
  const [hTicker, setHTicker] = useState('');
  const [hExchange, setHExchange] = useState<Exchange>('ASX');
  const [hQty, setHQty] = useState('');
  const [hAvg, setHAvg] = useState('');

  const [wTicker, setWTicker] = useState('');
  const [wExchange, setWExchange] = useState<Exchange>('ASX');

  const resetHoldingForm = () => {
    setEditingId(null);
    setHTicker('');
    setHQty('');
    setHAvg('');
  };

  const submitHolding = (event: React.FormEvent) => {
    event.preventDefault();
    if (editingId !== null) {
      updateHolding.mutate(
        { id: editingId, payload: { quantity: hQty || undefined, avg_cost: hAvg || null } },
        { onSuccess: resetHoldingForm },
      );
      return;
    }
    if (!hTicker.trim() || !hQty) return;
    createHolding.mutate(
      { ticker: hTicker.trim(), exchange: hExchange, quantity: hQty, avg_cost: hAvg || null },
      { onSuccess: resetHoldingForm },
    );
  };

  const submitWatchlist = (event: React.FormEvent) => {
    event.preventDefault();
    if (!wTicker.trim()) return;
    addWatchlist.mutate(
      { ticker: wTicker.trim(), exchange: wExchange },
      { onSuccess: () => setWTicker('') },
    );
  };

  const startEdit = (id: number, ticker: string, exchange: Exchange, qty: string, avg: string | null) => {
    setEditingId(id);
    setHTicker(ticker);
    setHExchange(exchange);
    setHQty(qty);
    setHAvg(avg ?? '');
  };

  const holdingError = createHolding.error || updateHolding.error || deleteHolding.error;
  const watchlistError = addWatchlist.error || removeWatchlist.error;

  return (
    <div className="space-y-8">
      {/* Holdings */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Holdings</h2>
        <form onSubmit={submitHolding} className="flex flex-wrap items-end gap-2">
          <input
            aria-label="Holding ticker"
            value={hTicker}
            onChange={(event) => setHTicker(event.target.value)}
            placeholder="Ticker"
            disabled={editingId !== null}
            className={`${inputClass} w-24`}
          />
          <select
            aria-label="Holding exchange"
            value={hExchange}
            onChange={(event) => setHExchange(event.target.value as Exchange)}
            disabled={editingId !== null}
            className={inputClass}
          >
            {EXCHANGES.map((ex) => (
              <option key={ex} value={ex}>
                {ex}
              </option>
            ))}
          </select>
          <input
            aria-label="Quantity"
            type="number"
            step="any"
            min="0"
            value={hQty}
            onChange={(event) => setHQty(event.target.value)}
            placeholder="Quantity"
            className={`${inputClass} w-28`}
          />
          <input
            aria-label="Average cost"
            type="number"
            step="any"
            min="0"
            value={hAvg}
            onChange={(event) => setHAvg(event.target.value)}
            placeholder="Avg cost"
            className={`${inputClass} w-28`}
          />
          <button
            type="submit"
            disabled={createHolding.isPending || updateHolding.isPending}
            className="apple-btn-primary rounded-full px-4 py-1.5 text-sm font-medium transition-colors focus:outline-hidden focus:ring-1 focus:ring-sky-500 disabled:opacity-50"
          >
            {editingId !== null ? 'Save' : 'Add'}
          </button>
          {editingId !== null ? (
            <button
              type="button"
              onClick={resetHoldingForm}
              className="rounded-full px-3 py-1.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
          ) : null}
        </form>
        {holdingError ? (
          <p role="alert" className="text-xs text-red-700 dark:text-red-300">
            {errorMessage(holdingError)}
          </p>
        ) : null}
        <ul className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)]">
          {(holdings.data ?? []).map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[var(--text-primary)]">{h.ticker}</span>
                <span className="text-xs text-[var(--text-secondary)]">{h.exchange}</span>
                <span className={sourceBadge(h.source)}>{h.source === 'stake' ? 'Stake' : 'Manual'}</span>
              </div>
              <div className="flex items-center gap-3 text-[var(--text-secondary)]">
                <span className="tabular-nums">
                  {h.quantity} @ {h.avg_cost ?? '-'}
                </span>
                <button
                  type="button"
                  onClick={() => startEdit(h.id, h.ticker, h.exchange, h.quantity, h.avg_cost)}
                  disabled={h.source === 'stake'}
                  title={h.source === 'stake' ? 'Stake holdings are updated by sync' : undefined}
                  className="font-medium text-[var(--accent)] hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => window.confirm(`Delete holding ${h.ticker}?`) && deleteHolding.mutate(h.id)}
                  className="font-medium text-red-700 hover:underline dark:text-red-300"
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
          {!(holdings.data ?? []).length ? (
            <li className="px-3.5 py-3 text-sm text-[var(--text-secondary)]">No holdings yet.</li>
          ) : null}
        </ul>
      </section>

      {/* Watchlist */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Watchlist</h2>
        <form onSubmit={submitWatchlist} className="flex flex-wrap items-end gap-2">
          <input
            aria-label="Watchlist ticker"
            value={wTicker}
            onChange={(event) => setWTicker(event.target.value)}
            placeholder="Ticker"
            className={`${inputClass} w-24`}
          />
          <select
            aria-label="Watchlist exchange"
            value={wExchange}
            onChange={(event) => setWExchange(event.target.value as Exchange)}
            className={inputClass}
          >
            {EXCHANGES.map((ex) => (
              <option key={ex} value={ex}>
                {ex}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={addWatchlist.isPending}
            className="apple-btn-primary rounded-full px-4 py-1.5 text-sm font-medium transition-colors focus:outline-hidden focus:ring-1 focus:ring-sky-500 disabled:opacity-50"
          >
            Add
          </button>
        </form>
        {watchlistError ? (
          <p role="alert" className="text-xs text-red-700 dark:text-red-300">
            {errorMessage(watchlistError)}
          </p>
        ) : null}
        <ul className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)]">
          {(watchlist.data ?? []).map((w) => (
            <li key={w.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[var(--text-primary)]">{w.ticker}</span>
                <span className="text-xs text-[var(--text-secondary)]">{w.exchange}</span>
                <span className={sourceBadge(w.source)}>{w.source === 'stake' ? 'Stake' : 'Manual'}</span>
              </div>
              <button
                type="button"
                onClick={() => window.confirm(`Remove ${w.ticker} from watchlist?`) && removeWatchlist.mutate(w.id)}
                className="font-medium text-red-700 hover:underline dark:text-red-300"
              >
                Delete
              </button>
            </li>
          ))}
          {!(watchlist.data ?? []).length ? (
            <li className="px-3.5 py-3 text-sm text-[var(--text-secondary)]">No watchlist entries yet.</li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}
