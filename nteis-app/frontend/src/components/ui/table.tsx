"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

export interface DataTableProps<T extends Record<string, unknown>> {
  columns: {
    key: string
    header: string
    sortable?: boolean
    align?: "left" | "right"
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
  const [sortState, setSortState] = React.useState<{
    key: string
    dir: "asc" | "desc"
  } | null>(null)

  React.useEffect(() => {
    setCurrentPage(1)
  }, [data.length])

  const sortedData = React.useMemo(() => {
    if (!sortState) return data
    const { key, dir } = sortState
    const mult = dir === "asc" ? 1 : -1
    return [...data].sort((a, b) => {
      const av = a[key]
      const bv = b[key]
      if (av == null && bv == null) return 0
      if (av == null) return 1
      if (bv == null) return -1
      if (typeof av === "number" && typeof bv === "number") {
        return (av - bv) * mult
      }
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * mult
    })
  }, [data, sortState])

  const toggleSort = (key: string) => {
    setCurrentPage(1)
    setSortState((prev) => {
      if (!prev || prev.key !== key) return { key, dir: "asc" }
      if (prev.dir === "asc") return { key, dir: "desc" }
      return null
    })
  }

  if (loading) {
    const skeletonRows = Math.min(pageSize, 5)
    return (
      <div
        role="status"
        aria-label="Loading records"
        className={cn("rounded-xl material-solid overflow-hidden", className)}
      >
        <div className="border-b border-black/10 dark:border-white/10 bg-black/[0.025] dark:bg-white/[0.03] px-4 py-3 flex gap-4">
          {columns.map((col) => (
            <div key={col.key} className="h-3 flex-1 rounded spatial-skeleton" />
          ))}
        </div>
        <div className="divide-y divide-black/5 dark:divide-white/5">
          {Array.from({ length: skeletonRows }).map((_, idx) => (
            <div key={idx} className="px-4 py-3.5 flex gap-4">
              {columns.map((col) => (
                <div key={col.key} className="h-3.5 flex-1 rounded spatial-skeleton" />
              ))}
            </div>
          ))}
        </div>
        <span className="sr-only">Loading records…</span>
      </div>
    )
  }

  if (data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-10 px-4 text-center text-sm text-spatial-muted border border-dashed border-black/10 dark:border-white/10 rounded-xl bg-black/[0.015] dark:bg-white/[0.015]">
        <p>{emptyMessage}</p>
      </div>
    )
  }

  const totalPages = Math.max(1, Math.ceil(sortedData.length / pageSize))
  const safePage = Math.min(currentPage, totalPages)
  const paginated = sortedData.slice(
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
              {columns.map((col) => {
                const isSortable = col.sortable !== false
                const isSorted = sortState?.key === col.key
                const ariaSort = isSorted
                  ? sortState.dir === "asc"
                    ? "ascending"
                    : "descending"
                  : undefined
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={ariaSort}
                    className={cn(
                      "px-4 py-3 text-xs font-semibold uppercase tracking-wider text-spatial-secondary whitespace-nowrap select-none",
                      col.align === "right" && "text-right",
                    )}
                  >
                    {isSortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={cn(
                          "inline-flex items-center gap-1 hover:text-spatial-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spatial-accent rounded",
                          col.align === "right" && "flex-row-reverse",
                        )}
                      >
                        <span>{col.header}</span>
                        <span
                          aria-hidden="true"
                          className={cn(
                            "text-[10px] transition-opacity",
                            isSorted ? "opacity-100 text-spatial-accent" : "opacity-35",
                          )}
                        >
                          {isSorted ? (sortState.dir === "asc" ? "▲" : "▼") : "↕"}
                        </span>
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-black/5 dark:divide-white/5 tabular-nums">
            {paginated.map((row, rowIndex) => (
              <tr
                key={`${rowIndex}-${safePage}`}
                className="hover:bg-black/[0.025] dark:hover:bg-white/[0.035] transition-colors duration-instant"
              >
                {columns.map((col) => {
                  const value = row[col.key]
                  return (
                    <td
                      key={col.key}
                      className={cn(
                        "px-4 py-3 text-spatial-ink whitespace-nowrap",
                        col.align === "right" && "text-right",
                      )}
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
