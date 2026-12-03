import { useMemo, useState } from 'react';

interface DataTableColumn<T> {
  key: string;
  label: string;
  sortable?: boolean;
  render?: (value: unknown, row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  loading?: boolean;
  emptyMessage?: string;
  className?: string;
}

export function DataTable<T>({
  columns,
  data,
  loading = false,
  emptyMessage = 'No data available.',
  className = '',
}: DataTableProps<T>): JSX.Element {
  if (loading) {
    return (
      <div className={`flex items-center justify-center py-12 ${className}`}>
        <span className="text-neutral-500">Loading...</span>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className={`flex items-center justify-center py-12 ${className}`}>
        <span className="text-neutral-500">{emptyMessage}</span>
      </div>
    );
  }

  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const sortedData = useMemo(() => {
    if (!sortKey) return data;
    return [...data].sort((a, b) => {
      const aVal = (a as unknown as Record<string, unknown>)[sortKey];
      const bVal = (b as unknown as Record<string, unknown>)[sortKey];
      if (aVal < bVal) return sortDir === 'asc' ? -1 : 1;
      if (aVal > bVal) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [data, sortKey, sortDir]);

  return (
    <div className={`rounded-xl border border-neutral-200 bg-white shadow-sm ${className}`}>
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-neutral-200 bg-neutral-50">
            {columns.map((col) => (
              <th
                key={col.key}
                onClick={() => {
                  if (!col.sortable) return;
                  setSortKey(col.key);
                  setSortDir(sortKey === col.key && sortDir === 'asc' ? 'desc' : 'asc');
                }}
                className={`px-4 py-3 text-xs font-medium text-neutral-600 uppercase tracking-wider cursor-default ${col.sortable ? 'cursor-pointer hover:bg-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-500 focus:ring-offset-1' : ''} ${sortKey === col.key ? 'text-neutral-900' : ''}`}
                role="columnheader"
                aria-sort={
                  sortKey === col.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
                }
              >
                {col.label}
                {col.sortable && sortKey === col.key && (
                  <span className="ml-1 text-neutral-400" aria-hidden="true">
                    {sortDir === 'asc' ? '▲' : '▼'}
                  </span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {sortedData.map((row, rowIndex) => (
            <tr key={rowIndex} className="hover:bg-neutral-50">
              {columns.map((col) => (
                <td key={col.key} className="px-4 py-3 text-sm text-neutral-700">
                  {col.render ? col.render(col.key in row ? (row as unknown as Record<string, unknown>)[col.key] : undefined, row) : (row as unknown as Record<string, unknown>)[col.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default DataTable;
