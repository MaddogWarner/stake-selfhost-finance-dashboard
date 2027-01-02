import { useTheme } from '../hooks/useTheme';

export default function ThemeToggle() {
  const { preference, resolved, toggleTheme } = useTheme();
  const isDark = resolved === 'dark';
  const nextLabel = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  const modeHint = preference === 'system' ? 'Following system' : `Pinned to ${preference}`;

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={nextLabel}
      title={`${nextLabel} (${modeHint})`}
      className="apple-btn-secondary inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors focus:outline-hidden focus:ring-1 focus:ring-sky-500"
    >
      {isDark ? (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="h-4 w-4"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
      ) : (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="h-4 w-4"
        >
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      )}
    </button>
  );
}
