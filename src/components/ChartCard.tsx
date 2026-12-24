import React, { useMemo, useState, useEffect } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import './ChartCard.css';

interface ChartCardProps {
  title: string;
  subtitle?: string;
  data: any[];
  hasNoLimit: boolean;
  onPrevWeek?: () => void;
  onNextWeek?: () => void;
  isPrevDisabled?: boolean;
  isNextDisabled?: boolean;
  isDark?: boolean;
  weekTotals?: {
    normal: number;
    overtime: number;
    total: number;
  };
}

export const ChartCard: React.FC<ChartCardProps> = ({
  title,
  subtitle,
  data,
  hasNoLimit,
  onPrevWeek,
  onNextWeek,
  isPrevDisabled = false,
  isNextDisabled = false,
  isDark = false,
  weekTotals,
}) => {
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsMounted(true);
    }, 80);
    return () => clearTimeout(timer);
  }, []);

  const tickColor = isDark ? '#94A3B8' : '#64748B';
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.06)';
  const barColorNormal = '#2563EB';
  const barColorOvertime = '#6366F1';

  const yAxisTicks = useMemo(() => {
    let maxVal = 0;
    if (data && data.length > 0) {
      maxVal = data.reduce((max, entry) => {
        const total = (entry['Ore Normale'] || 0) + (entry['Ore Suplimentare'] || 0);
        return Math.max(max, total);
      }, 0);
    }
    const upperBound = Math.max(10, Math.ceil(maxVal));
    const step = upperBound <= 10 ? 2.5 : Math.ceil(upperBound / 4);
    const ticks = [];
    for (let t = 0; t <= upperBound; t += step) {
      ticks.push(t);
    }
    if (!ticks.includes(upperBound)) {
      ticks.push(upperBound);
    }
    return ticks;
  }, [data]);

  const formatHoursMinutes = (hoursDecimal: number) => {
    if (isNaN(hoursDecimal) || hoursDecimal <= 0) return '0h 00m';
    const totalMinutes = Math.round(hoursDecimal * 60);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  };

  return (
    <div className="w-full min-w-0 p-4 sm:p-5 nm-card">
      {/* Header with Week Navigation */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <button
          onClick={onPrevWeek}
          disabled={isPrevDisabled}
          className={`nm-btn-round !w-8 !h-8 ${
            isPrevDisabled ? 'opacity-30 cursor-not-allowed' : ''
          }`}
          aria-label="Săptămâna anterioară"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center min-w-0 flex-1 text-center">
          <h3 className="font-semibold text-xs tracking-wide uppercase text-[var(--nm-text)] truncate">
            {title}
          </h3>
          {subtitle && (
            <span className="text-[11px] font-medium text-[var(--nm-text-muted)] tabular-nums mt-0.5">
              {subtitle}
            </span>
          )}
        </div>

        <button
          onClick={onNextWeek}
          disabled={isNextDisabled}
          className={`nm-btn-round !w-8 !h-8 ${
            isNextDisabled ? 'opacity-30 cursor-not-allowed' : ''
          }`}
          aria-label="Săptămâna următoare"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Legend & Weekly Total */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pt-3 border-t border-[var(--nm-border)] text-[11px]">
        <div className="flex items-center gap-3 text-[var(--nm-text-muted)]">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#2563EB]" />
            <span>Normale</span>
          </div>
          {!hasNoLimit && (
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#6366F1]" />
              <span>Suplimentare</span>
            </div>
          )}
        </div>

        {weekTotals && (
          <div className="text-[var(--nm-text-muted)] tabular-nums">
            Total: <span className="text-[var(--nm-text)] font-semibold">{formatHoursMinutes(weekTotals.total)}</span>
          </div>
        )}
      </div>

      {/* Chart Container */}
      <div className="w-full min-w-0 overflow-hidden h-[200px]">
        {isMounted ? (
          <ResponsiveContainer width="100%" height={200} minWidth={0}>
            <BarChart
              data={data}
              margin={{ top: 8, right: 6, left: -14, bottom: 2 }}
              barCategoryGap="24%"
            >
              <CartesianGrid
                stroke={gridColor}
                vertical={false}
                strokeDasharray="3 3"
              />
              <XAxis
                dataKey="name"
                tick={{ fill: tickColor, fontSize: 11, fontWeight: 500 }}
                axisLine={false}
                tickLine={false}
                interval={0}
              />
              <YAxis
                width={30}
                tick={{ fill: tickColor, fontSize: 10, fontWeight: 500 }}
                axisLine={false}
                tickLine={false}
                domain={[0, 'auto']}
                ticks={yAxisTicks}
              />
              <Tooltip
                cursor={{ fill: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(15, 23, 42, 0.04)' }}
                contentStyle={{
                  backgroundColor: isDark ? '#1E293B' : '#0F172A',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '8px 12px',
                  boxShadow: '0 8px 20px rgba(0,0,0,0.2)',
                  color: '#FFFFFF',
                  fontSize: '12px',
                }}
                labelStyle={{ color: '#94A3B8', marginBottom: '4px', fontSize: '11px', fontWeight: 600 }}
                formatter={(value: any, name: any) => {
                  if (typeof value !== 'number') return [value, name];
                  const hrs = Math.floor(value);
                  const mins = Math.round((value - hrs) * 60);
                  return [`${hrs}h ${String(mins).padStart(2, '0')}m`, name];
                }}
              />
              <Bar
                dataKey="Ore Normale"
                stackId="a"
                fill={barColorNormal}
                maxBarSize={20}
                radius={hasNoLimit ? [4, 4, 0, 0] : [0, 0, 0, 0]}
              />
              {!hasNoLimit && (
                <Bar
                  dataKey="Ore Suplimentare"
                  stackId="a"
                  fill={barColorOvertime}
                  maxBarSize={20}
                  radius={[4, 4, 0, 0]}
                />
              )}
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <div className="animate-spin rounded-full h-6 w-6 border-2 border-blue-500 border-t-transparent" />
          </div>
        )}
      </div>
    </div>
  );
};
