import { Source } from 'lucide-react';

interface SourceCitationProps {
  source: string;
  url?: string;
  accessDate?: string;
  className?: string;
}

export function SourceCitation({
  source,
  url,
  accessDate,
  className = '',
}: SourceCitationProps): JSX.Element {
  return (
    <div
      className={`flex items-start gap-2 p-3 rounded-lg border border-neutral-200 bg-neutral-50 text-xs text-neutral-600 ${className}`}
    >
      <Source className="w-4 h-4 shrink-0 text-neutral-400 mt-0.5" aria-hidden="true" />
      <div className="leading-relaxed">
        <p className="font-medium text-neutral-700">Source</p>
        <p className="text-neutral-600">
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:text-blue-700 underline underline-offset-2">
              {source}
            </a>
          ) : (
            source
          )}
        </p>
        {accessDate && (
          <p className="text-neutral-500 mt-0.5">Accessed: {accessDate}</p>
        )}
      </div>
    </div>
  );
}

export default SourceCitation;
