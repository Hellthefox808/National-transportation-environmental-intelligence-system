import { TrendingUp, TrendingDown, Minus } from 'lucide-react';

interface KPICardProps {
  title: string;
  value: string | number;
  unit?: string;
  change?: {
    value: number;
    label: string;
  };
  provenance?: 'MEASURED' | 'ESTIMATED' | 'MODELLED';
  reportingPeriod?: string;
  className?: string;
}

function getTrendIcon(changeValue?: number): React.ElementType {
  if (changeValue === undefined) return Minus;
  if (changeValue > 0) return TrendingUp;
  if (changeValue < 0) return TrendingDown;
  return Minus;
}

export function KPICard({
  title,
  value,
  unit,
  change,
  provenance,
  reportingPeriod,
  className = '',
}: KPICardProps): JSX.Element {
  const TrendIcon = change !== undefined ? getTrendIcon(change.value) : Minus;
  const isPositive = change !== undefined && change.value > 0;
  const isNegative = change !== undefined && change.value < 0;

  return (
    <div
      className={`flex flex-col gap-3 p-5 rounded-xl border border-neutral-200 bg-white shadow-sm ${className}`}
    >
      <div className="flex items-baseline gap-1">
        <span className="text-3xl font-semibold text-neutral-800 tabular-nums">
          {value}
        </span>
        {unit && <span className="text-base text-neutral-500">{unit}</span>}
      </div>

      <h3 className="text-sm font-medium text-neutral-600">{title}</h3>

      {provenance && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[0.7rem] font-medium border bg-neutral-100 text-neutral-700 border-neutral-200">
          {provenance}
        </span>
      )}

      {reportingPeriod && (
        <p className="text-xs text-neutral-400">{reportingPeriod}</p>
      )}

      {change !== undefined && (
        <div className={`flex items-center gap-1.5 mt-auto text-sm font-medium ${isPositive ? 'text-green-600' : isNegative ? 'text-red-600' : 'text-neutral-500'}`}>
          <TrendIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{Math.abs(change.value)}%</span>
          <span>{change.label}</span>
        </div>
      )}
    </div>
  );
}

export default KPICard;
