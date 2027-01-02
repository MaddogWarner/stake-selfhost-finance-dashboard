import { useSettings, useUpdateSettings } from '../hooks/useSettings';
import type { DataSource } from '../types';

const SOURCE_LABELS: Record<DataSource, string> = {
  both: 'FMP + Yahoo Finance',
  yfinance: 'Yahoo Finance Only',
  fmp: 'FMP Only',
};

export default function SettingsPanel() {
  const { data: settings } = useSettings();
  const { mutate, isPending, isSuccess } = useUpdateSettings();

  return (
    <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
      <label htmlFor="data-source" className="whitespace-nowrap font-medium">
        Source
      </label>
      <select
        id="data-source"
        value={settings?.data_source ?? 'both'}
        disabled={isPending}
        onChange={(event) => mutate({ data_source: event.target.value as DataSource })}
        className="apple-input rounded-full px-3 py-1.5 text-xs font-medium focus:outline-hidden focus:ring-1 focus:ring-sky-500"
      >
        {(Object.entries(SOURCE_LABELS) as [DataSource, string][]).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      {isSuccess ? (
        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Saved</span>
      ) : null}
    </div>
  );
}
