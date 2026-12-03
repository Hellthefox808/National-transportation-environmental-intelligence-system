import { Loader2 } from 'lucide-react';

interface LoadingStateProps {
  message?: string;
  className?: string;
}

export function LoadingState({
  message = 'Loading...',
  className = '',
}: LoadingStateProps): JSX.Element {
  return (
    <div
      className={`flex flex-col items-center justify-center py-12 gap-3 ${className}`}
      role="status"
      aria-label={message}
    >
      <Loader2 className="w-8 h-8 text-neutral-500 animate-spin" aria-hidden="true" />
      <p className="text-sm text-neutral-500">{message}</p>
    </div>
  );
}

export default LoadingState;
