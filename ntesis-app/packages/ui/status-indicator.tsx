import { Activity, AlertCircle, CheckCircle2, Clock } from 'lucide-react';

const statusConfig: Record<string, { icon: React.ElementType; color: string; label: string }> = {
  operational: { icon: CheckCircle2, color: 'text-green-600 bg-green-50', label: 'Operational' },
  degraded: { icon: AlertCircle, color: 'text-amber-600 bg-amber-50', label: 'Degraded' },
  offline: { icon: AlertCircle, color: 'text-red-600 bg-red-50', label: 'Offline' },
  maintenance: { icon: Clock, color: 'text-blue-600 bg-blue-50', label: 'Maintenance' },
};

interface StatusIndicatorProps {
  status: keyof typeof statusConfig;
  label?: string;
  className?: string;
}

export function StatusIndicator({
  status,
  label,
  className = '',
}: StatusIndicatorProps): JSX.Element {
  const config = statusConfig[status];
  const Icon = config.icon;

  return (
    <span
      className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-xs font-medium border ${config.color} border-opacity-50 ${className}`}
      aria-label={`${config.label} system status`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      {label ?? config.label}
    </span>
  );
}

export default StatusIndicator;
