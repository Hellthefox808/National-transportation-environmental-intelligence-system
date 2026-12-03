"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

export interface DataTableProps<T extends Record<string, unknown>> {
  columns: {
    key: string
    header: string
    render?: (value: unknown, row: T) => React.ReactNode
  }[]
  data: T[]
  loading?: boolean
  emptyMessage?: string
  pageSize?: number
  className?: string
  ariaLabel?: string
}

export function DataTable<T extends Record<string, unknown>>({
  columns,
  data,
  loading = false,
  emptyMessage = "No records available.",
  pageSize = 10,
  className,
  ariaLabel = "Data records",
}: DataTableProps<T>) {
  const [currentPage, setCurrentPage] = React.useState(1)

  React.useEffect(() => {
    setCurrentPage(1)
  }, [data.length])

  if (loading) {
    return (
      <div
        role="status"
        className="flex flex-col items-center justify-center py-10 gap-2 text-sm text-spatial-secondary"
      >
        <div className="h-5 w-5 rounded-full border-2 border-spatial-accent border-t-transparent animate-spin" />
        <span>Loading records…</span>
      </div>
    )
  }

  if (data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-10 text-sm text-spatial-muted border border-dashed border-black/10 dark:border-white/10 rounded-xl">
        <p>{emptyMessage}</p>
      </div>
    )
  }

  const totalPages = Math.max(1, Math.ceil(data.length / pageSize))
  const safePage = Math.min(currentPage, totalPages)
  const paginated = data.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  )

  return (
    <div
      className={cn(
        "rounded-xl material-solid overflow-hidden",
        className,
      )}
    >
      <div className="overflow-x-auto">
        <table aria-label={ariaLabel} className="w-full text-sm text-left border-collapse">
          <thead>
            <tr className="border-b border-black/10 dark:border-white/10 bg-black/[0.025] dark:bg-white/[0.03]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-spatial-secondary whitespace-nowrap"
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-black/5 dark:divide-white/5 tabular-nums">
            {paginated.map((row, rowIndex) => (
              <tr
                key={`${rowIndex}-${safePage}`}
                className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors duration-instant"
              >
                {columns.map((col) => {
                  const value = row[col.key]
                  return (
                    <td
                      key={col.key}
                      className="px-4 py-3 text-spatial-ink whitespace-nowrap"
                    >
                      {col.render ? (
                        col.render(value, row)
                      ) : value === null || value === undefined ? (
                        <span className="text-spatial-muted">–</span>
                      ) : (
                        <span>{String(value)}</span>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="border-t border-black/10 dark:border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-spatial-secondary tabular-nums">
            Showing{" "}
            <span className="font-semibold text-spatial-ink">
              {(safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, data.length)}
            </span>{" "}
            of {data.length}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
              disabled={safePage === 1}
            >
              Previous
            </Button>
            <span className="text-xs text-spatial-secondary tabular-nums px-1">
              {safePage} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setCurrentPage((p) => Math.min(p + 1, totalPages))
              }
              disabled={safePage === totalPages}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
