import clsx from 'clsx';

export default function SignalBadge({ label, tone = 'neutral' }: { label: string; tone?: 'good' | 'bad' | 'neutral' }) {
  const glyph = tone === 'good' ? '▲' : tone === 'bad' ? '▼' : '•';
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium',
        tone === 'good' && 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
        tone === 'bad' && 'bg-red-500/12 text-red-700 dark:text-red-300',
        tone === 'neutral' && 'apple-tile text-[var(--text-secondary)]',
      )}
    >
      <span aria-hidden="true" className="text-[9px]">
        {glyph}
      </span>
      {label}
    </span>
  );
}
