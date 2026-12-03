interface ChartWrapperProps {
  title: string;
  children: React.ReactNode;
  provenance?: 'MEASURED' | 'ESTIMATED' | 'MODELLED';
  reportingPeriod?: string;
  unit?: string;
  className?: string;
}

export function ChartWrapper({
  title,
  children,
  provenance,
  reportingPeriod,
  unit,
  className = '',
}: ChartWrapperProps): JSX.Element {
  return (
    <div className={`rounded-xl border border-neutral-200 bg-white shadow-sm ${className}`}>
      <div className="flex flex-col gap-2 p-5 border-b border-neutral-100">
        <h3 className="text-sm font-semibold text-neutral-800">{title}</h3>
        <div className="flex items-center gap-3">
          {provenance && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[0.7rem] font-medium border bg-neutral-100 text-neutral-700 border-neutral-200">
              {provenance}
            </span>
          )}
          {reportingPeriod && (
            <span className="text-xs text-neutral-500">{reportingPeriod}</span>
          )}
          {unit && (
            <span className="text-xs text-neutral-500">{unit}</span>
          )}
        </div>
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

export default ChartWrapper;
