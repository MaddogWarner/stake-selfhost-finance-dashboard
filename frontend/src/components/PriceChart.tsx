import { Line, LineChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useTheme } from '../hooks/useTheme';
import type { PricePoint } from '../types';

export default function PriceChart({ data }: { data: PricePoint[] }) {
  const { resolved } = useTheme();
  const isDark = resolved === 'dark';
  const first = data.find((point) => point.close !== null)?.close ?? 0;
  const last = [...data].reverse().find((point) => point.close !== null)?.close ?? first;
  const up = last >= first;
  const colour = up ? (isDark ? '#30d158' : '#18794e') : isDark ? '#ff453a' : '#c92a2a';

  return (
    <div className="h-20 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data}>
          <Tooltip
            contentStyle={{
              background: isDark ? 'rgba(28, 28, 30, 0.94)' : 'rgba(255, 255, 255, 0.96)',
              border: isDark ? '1px solid rgba(255, 255, 255, 0.14)' : '1px solid rgba(0, 0, 0, 0.1)',
              borderRadius: 12,
              boxShadow: isDark ? '0 8px 24px rgba(0,0,0,0.5)' : '0 8px 24px rgba(0,0,0,0.1)',
              color: isDark ? '#f5f5f7' : '#1d1d1f',
              fontSize: 12,
            }}
            labelStyle={{ color: isDark ? '#a1a1a6' : '#515154', fontWeight: 500 }}
          />
          <Line type="monotone" dataKey="close" stroke={colour} strokeWidth={2} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
