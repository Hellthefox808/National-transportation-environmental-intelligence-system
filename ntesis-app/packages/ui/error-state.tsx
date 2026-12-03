import { AlertCircle, RefreshCw } from 'lucide-react';

interface ErrorStateProps {
  title: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel = 'Retry',
  className = '',
}: ErrorStateProps): JSX.Element {
  return (
    <div
      className={`flex flex-col items-center justify-center py-12 text-center gap-3 ${className}`}
      role="alert"
    >
      <AlertCircle className="w-12 h-12 text-red-500" aria-hidden="true" />
      <h3 className="text-lg font-semibold text-neutral-800">{title}</h3>
      {description && <p className="text-neutral-500 max-w-sm">{description}</p>}
      {onRetry && (
        <button
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-neutral-900 text-white text-sm font-medium hover:bg-neutral-800 focus:outline-none focus:ring-2 focus:ring-neutral-500 focus:ring-offset-2 transition-colors"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          {retryLabel}
        </button>
      )}
    </div>
  );
}

export default ErrorState;
