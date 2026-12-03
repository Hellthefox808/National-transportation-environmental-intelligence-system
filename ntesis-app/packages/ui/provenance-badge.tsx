import { BadgeProps } from 'react';

export type ProvenanceType = 'MEASURED' | 'ESTIMATED' | 'MODELLED';

const provenanceConfig: Record<ProvenanceType, { label: string; color: string }> = {
  MEASURED: { label: 'MEASURED', color: 'bg-neutral-100 text-neutral-700 border-neutral-200' },
  ESTIMATED: { label: 'ESTIMATED', color: 'bg-amber-100 text-amber-700 border-amber-200' },
  MODELLED: { label: 'MODELLED', color: 'bg-blue-100 text-blue-700 border-blue-200' },
};

export function ProvenanceBadge({
  type,
  className = '',
}: {
  type: ProvenanceType;
  className?: string;
}): JSX.Element {
  const config = provenanceConfig[type];

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[0.75rem] font-medium border ${config.color} ${className}`}
      aria-label={`${config.label} data`}
    >
      <span className="w-1.5 h-1.5 rounded-full" aria-hidden="true" />
      {config.label}
    </span>
  );
}

export default ProvenanceBadge;
