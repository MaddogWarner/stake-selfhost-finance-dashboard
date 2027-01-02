import clsx from 'clsx';
import { useEffect, useState } from 'react';
import type { Exchange } from '../types';

function isMarketOpen(exchange: Exchange): boolean {
  const timezone = exchange === 'ASX' ? 'Australia/Sydney' : 'America/New_York';
  const parts = new Intl.DateTimeFormat('en-AU', {
    timeZone: timezone,
    hour: 'numeric',
    minute: 'numeric',
    weekday: 'short',
    hourCycle: 'h23',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const weekday = get('weekday');
  const totalMinutes = parseInt(get('hour'), 10) * 60 + parseInt(get('minute'), 10);

  if (['Sat', 'Sun'].includes(weekday) || Number.isNaN(totalMinutes)) return false;
  return exchange === 'ASX' ? totalMinutes >= 600 && totalMinutes <= 960 : totalMinutes >= 570 && totalMinutes <= 960;
}

export default function MarketStatusBadge({ exchange }: { exchange: Exchange }) {
  const [open, setOpen] = useState(() => isMarketOpen(exchange));
  useEffect(() => {
    setOpen(isMarketOpen(exchange));
    const timer = window.setInterval(() => setOpen(isMarketOpen(exchange)), 60_000);
    return () => window.clearInterval(timer);
  }, [exchange]);
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide',
        open
          ? 'border-emerald-500/25 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
          : 'apple-tile border-[var(--border-subtle)] text-[var(--text-secondary)]',
      )}
    >
      <span
        aria-hidden="true"
        className={clsx(
          'h-1.5 w-1.5 rounded-full',
          open ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-neutral-400 dark:bg-neutral-500',
        )}
      />
      {exchange} {open ? 'OPEN' : 'CLOSED'}
    </span>
  );
}
