import type { NewsItemType } from '../types';

function safeHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

export default function NewsItem({ item }: { item: NewsItemType }) {
  const content = (
    <span className="line-clamp-1 text-xs leading-relaxed text-[var(--text-primary)]">
      {item.headline}
      {item.source ? <span className="text-[var(--text-secondary)]"> · {item.source}</span> : null}
    </span>
  );

  const href = safeHref(item.url);
  if (!href) return content;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="block rounded-lg py-0.5 transition-colors hover:text-[var(--accent)] focus:outline-hidden focus:ring-1 focus:ring-sky-500"
    >
      {content}
    </a>
  );
}
