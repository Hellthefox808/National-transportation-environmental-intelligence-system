"use client"

import { useCallback, useEffect, useState } from "react"
import { AppShell } from "@/components/layout"
import {
  listStataFiles,
  getStataFileInfo,
  previewStataFile,
  uploadStataFile,
  StataFileInfo,
  StataPreviewResponse,
} from "@/lib/api"
import { useExperience } from "@/contexts/experience-context"
import { useAuth } from "@/contexts/auth-context"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { formatNumber } from "@/lib/utils"
import { DataTable } from "@/components/ui/table"

export default function StataPage() {
  const { isAuthenticated, isHydrated } = useAuth()
  const { beginProcessing, endProcessing, notify } = useExperience()
  const [files, setFiles] = useState<string[]>([])
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [fileInfo, setFileInfo] = useState<StataFileInfo | null>(null)
  const [preview, setPreview] = useState<StataPreviewResponse | null>(null)
  const [uploading, setUploading] = useState(false)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [backendUnavailable, setBackendUnavailable] = useState(false)
  const [error, setError] = useState("")

  const handleLoadFile = useCallback(
    async (filename: string) => {
      setSelectedFile(filename)
      setError("")
      setLoadingPreview(true)
      beginProcessing()
      try {
        const [info, prev] = await Promise.all([
          getStataFileInfo(filename),
          previewStataFile(filename, 20),
        ])
        setFileInfo(info)
        setPreview(prev)
      } catch (err: unknown) {
        const detail =
          (err as { response?: { data?: { detail?: string } } })?.response?.data
            ?.detail || "Failed to load file info."
        setError(detail)
      } finally {
        endProcessing()
        setLoadingPreview(false)
      }
    },
    [beginProcessing, endProcessing],
  )

  useEffect(() => {
    if (!isHydrated || !isAuthenticated) return
    listStataFiles()
      .then((list) => {
        const safeList = Array.isArray(list) ? list : []
        setFiles(safeList)
        if (safeList.length > 0) {
          handleLoadFile(safeList[0])
        }
      })
      .catch((err: unknown) => {
        const status = (err as { response?: { status?: number } })?.response?.status
        if (status === 501) {
          setBackendUnavailable(true)
        } else {
          setError("Failed to load Stata files.")
        }
      })
  }, [handleLoadFile, isAuthenticated, isHydrated])

  const handleUpload = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError("")
    const form = e.currentTarget
    const input = form.elements.namedItem("file") as HTMLInputElement
    if (!input.files?.[0]) {
      setError("Please select a .dta file.")
      return
    }
    setUploading(true)
    beginProcessing()
    try {
      const result = await uploadStataFile(input.files[0])
      setFiles((prev) =>
        prev.includes(result.filename) ? prev : [...prev, result.filename],
      )
      input.value = ""
      notify({
        tone: "success",
        title: "Stata Dataset Uploaded",
        message: `${result.filename} (${result.records} records) ingested.`,
      })
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status
      if (status === 501) {
        setBackendUnavailable(true)
      }
      const detail =
        (err as { response?: { data?: { detail?: string } } })?.response?.data
          ?.detail || "Upload failed."
      setError(detail)
      notify({
        tone: "error",
        title: "Upload Failed",
        message: detail,
      })
    } finally {
      endProcessing()
      setUploading(false)
    }
  }

  return (
    <AppShell
      title="Stata Data Management"
      subtitle="Upload, inspect, and preview Stata .dta datasets (synthetic prototype)"
      boundaryText="PROTOTYPE v0.2 — Synthetic Data Only. No live government database access."
    >
      {backendUnavailable && (
        <div
          role="note"
          className="mb-6 rounded-2xl material-frosted border-amber-500/30 bg-amber-500/10 px-5 py-4 text-sm text-amber-900 dark:text-amber-200 space-y-1"
        >
          <p className="font-semibold">Python FastAPI Backend Required for .dta Processing</p>
          <p className="text-xs opacity-90">
            Binary Stata ingestion runs in Python (pyreadstat/pandas). Attach BACKEND_INTERNAL_URL on Vercel or run locally with docker compose up.
          </p>
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        <Card material="frosted" hover className="lg:col-span-5">
          <h2 className="text-lg font-semibold text-spatial-ink mb-1">
            Upload .dta Dataset
          </h2>
          <p className="text-xs text-spatial-secondary mb-4">
            Accepted format: Stata binary dataset (.dta)
          </p>

          <form onSubmit={handleUpload} className="space-y-4">
            <div className="rounded-xl border border-dashed border-black/15 dark:border-white/20 p-4 bg-black/[0.02] dark:bg-white/[0.02]">
              <Input
                type="file"
                name="file"
                accept=".dta"
                aria-label="Select Stata .dta file"
                className="border-0 bg-transparent p-0 min-h-0 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-spatial-accent/15 file:text-spatial-accent cursor-pointer"
              />
            </div>
            {uploading && (
              <div
                role="progressbar"
                aria-label="Upload progress"
                aria-valuetext="Uploading Stata dataset"
                className="h-1.5 w-full rounded-full bg-black/5 dark:bg-white/10 overflow-hidden"
              >
                <div className="h-full w-2/3 rounded-full bg-spatial-accent animate-pulse" />
              </div>
            )}
            <Button type="submit" className="w-full" disabled={backendUnavailable} isLoading={uploading}>
              Upload Stata File
            </Button>
          </form>
        </Card>

        <Card material="frosted" hover className="lg:col-span-7">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold text-spatial-ink">
                Available Datasets
              </h2>
              <p className="text-xs text-spatial-secondary">
                Select a dataset to inspect schema and sample rows
              </p>
            </div>
            <Badge variant="secondary" className="tabular-nums">
              {files.length} files
            </Badge>
          </div>

          {files.length === 0 ? (
            <div className="py-10 text-center text-sm text-spatial-muted border border-dashed border-black/10 dark:border-white/10 rounded-xl">
              No Stata files found in prototype repository.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {files.map((f) => {
                const active = selectedFile === f
                return (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleLoadFile(f)}
                    className={`flex items-center justify-between px-3.5 min-h-[44px] rounded-xl text-sm font-medium transition-all duration-micro text-left ${
                      active
                        ? "material-crystal text-spatial-ink"
                        : "bg-black/[0.03] dark:bg-white/[0.04] text-spatial-secondary hover:text-spatial-ink hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                    }`}
                  >
                    <span className="truncate font-mono text-xs">{f}</span>
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ml-2 ${
                        active ? "bg-spatial-accent" : "bg-spatial-muted/40"
                      }`}
                    />
                  </button>
                )
              })}
            </div>
          )}
        </Card>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-6 rounded-xl bg-red-500/10 border border-red-500/25 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {selectedFile && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card material="crystal" hover className="lg:col-span-1">
            <h2 className="text-lg font-semibold text-spatial-ink mb-4">
              File Metadata
            </h2>
            {fileInfo ? (
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <span className="text-spatial-secondary">Filename</span>
                  <span className="font-mono text-xs text-spatial-ink truncate max-w-[160px]">
                    {fileInfo.filename}
                  </span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <span className="text-spatial-secondary">Variables</span>
                  <span className="font-semibold text-spatial-ink tabular-nums">
                    {formatNumber(fileInfo.variable_count)}
                  </span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <span className="text-spatial-secondary">Observations</span>
                  <span className="font-semibold text-spatial-ink tabular-nums">
                    {formatNumber(fileInfo.observation_count)}
                  </span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <span className="text-spatial-secondary">Size</span>
                  <span className="font-mono text-xs text-spatial-ink tabular-nums">
                    {(fileInfo.file_size_bytes / 1024).toFixed(1)} KB
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-sm text-spatial-muted">Loading metadata…</p>
            )}
          </Card>

          <Card material="frosted" className="lg:col-span-2">
            <h2 className="text-lg font-semibold text-spatial-ink mb-4">
              Data Preview
            </h2>
            <DataTable
              columns={
                preview?.columns.map((col) => ({
                  key: col,
                  header: col,
                })) ?? []
              }
              data={preview?.preview ?? []}
              loading={loadingPreview}
              pageSize={preview?.row_count || 10}
              emptyMessage="No data rows available to preview."
            />
            {preview?.boundary_notice && (
              <p className="text-xs text-spatial-muted mt-3">
                {preview.boundary_notice}
              </p>
            )}
          </Card>
        </div>
      )}
    </AppShell>
  )
}
