"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { useExperience } from "@/contexts/experience-context"
import { useAuth } from "@/contexts/auth-context"
import { cn } from "@/lib/utils"

interface NavItem {
  name: string
  href: string
  icon:
    | "dashboard"
    | "domains"
    | "india-map"
    | "calculator"
    | "stata"
    | "reports"
    | "audit"
    | "settings"
}

const NAV_ITEMS: NavItem[] = [
  { name: "Dashboard", href: "/dashboard", icon: "dashboard" },
  { name: "Domains & Indicators", href: "/domains", icon: "domains" },
  { name: "India 3D Map", href: "/india-map", icon: "india-map" },
  { name: "Emission Calculator", href: "/calculator", icon: "calculator" },
  { name: "Stata Data", href: "/stata", icon: "stata" },
  { name: "Reports & Alerts", href: "/reports", icon: "reports" },
  { name: "Governance & Audit", href: "/audit", icon: "audit" },
  { name: "Settings", href: "/settings", icon: "settings" },
]

function NavIcon({ name }: { name: NavItem["icon"] }) {
  const cls = "w-[18px] h-[18px] shrink-0"
  switch (name) {
    case "dashboard":
      return (
        <svg aria-hidden="true" className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="7" height="9" rx="1.5" />
          <rect x="14" y="3" width="7" height="5" rx="1.5" />
          <rect x="14" y="12" width="7" height="9" rx="1.5" />
          <rect x="3" y="16" width="7" height="5" rx="1.5" />
        </svg>
      )
    case "india-map":
      return (
        <svg aria-hidden="true" className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8" />
          <path d="M3.6 15h16.8" />
          <path d="M12 3a14 14 0 0 1 0 18" />
          <path d="M12 3a14 14 0 0 0 0 18" />
        </svg>
      )
    case "calculator":
      return (
        <svg aria-hidden="true" className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="2" width="16" height="20" rx="2" />
          <line x1="8" y1="6" x2="16" y2="6" />
          <line x1="8" y1="11" x2="8.01" y2="11" />
          <line x1="12" y1="11" x2="12.01" y2="11" />
          <line x1="16" y1="11" x2="16.01" y2="11" />
          <line x1="8" y1="15" x2="8.01" y2="15" />
          <line x1="12" y1="15" x2="12.01" y2="15" />
          <line x1="16" y1="15" x2="16.01" y2="15" />
          <line x1="8" y1="19" x2="16" y2="19" />
        </svg>
      )
    case "stata":
      return (
        <svg aria-hidden="true" className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="12" cy="5" rx="9" ry="3" />
          <path d="M3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5" />
          <path d="M3 12c0 1.66 4.03 3 9 3s9-1.34 9-3" />
        </svg>
      )
    case "domains":
      return (
        <svg aria-hidden="true" className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 7h18" />
          <path d="M3 12h18" />
          <path d="M3 17h18" />
        </svg>
      )
    case "reports":
      return (
        <svg aria-hidden="true" className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="8" y1="13" x2="16" y2="13" />
          <line x1="8" y1="17" x2="14" y2="17" />
        </svg>
      )
    case "audit":
      return (
        <svg aria-hidden="true" className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      )
    case "settings":
      return (
        <svg aria-hidden="true" className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      )
  }
}

interface SidebarProps {
  user?: { username: string; role: string } | null
  onLogout: () => void
  onNavigate?: () => void
}

export function Sidebar({ user, onLogout, onNavigate }: SidebarProps) {
  const pathname = usePathname()
  const { theme, toggleTheme, isProcessing } = useExperience()

  return (
    <div className="flex flex-col h-full w-64 material-frosted rounded-none border-y-0 border-l-0">
      <div className="flex items-center justify-between px-5 py-5 border-b border-black/5 dark:border-white/10">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spatial-accent rounded-lg"
        >
          <div className="w-9 h-9 rounded-xl material-crystal flex items-center justify-center text-spatial-accent">
            <svg aria-hidden="true" className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2L3 7v10l9 5 9-5V7l-9-5z" />
              <path d="M12 22V12" />
              <path d="M21 7l-9 5-9-5" />
            </svg>
          </div>
          <div>
            <span className="block font-semibold text-sm tracking-tight text-spatial-ink">
              NTEIS
            </span>
            <span className="block text-[11px] text-spatial-muted font-mono">
              v0.2 SPATIAL
            </span>
          </div>
        </Link>

        {isProcessing && (
          <span
            role="status"
            aria-label="Active computation"
            title="Active computation"
            className="h-2.5 w-2.5 rounded-full bg-teal-500 animate-pulse"
          >
            <span className="sr-only">Active computation</span>
          </span>
        )}
      </div>

      <nav aria-label="Primary navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const isActive = pathname === item.href
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 px-3.5 min-h-[44px] rounded-xl text-sm font-medium transition-all duration-micro ease-standard",
                isActive
                  ? "material-crystal text-spatial-ink shadow-sm"
                  : "text-spatial-secondary hover:text-spatial-ink hover:bg-black/[0.04] dark:hover:bg-white/[0.06]",
              )}
            >
              <span className={cn(isActive ? "text-spatial-accent" : "text-spatial-muted")}>
                <NavIcon name={item.icon} />
              </span>
              <span>{item.name}</span>
            </Link>
          )
        })}
      </nav>

      <div className="p-4 border-t border-black/5 dark:border-white/10 space-y-3">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === "light" ? "dark" : "light"} spatial theme`}
          className="w-full flex items-center justify-between px-3.5 min-h-[40px] rounded-xl material-ambient text-xs font-medium text-spatial-secondary hover:text-spatial-ink transition-colors duration-micro"
        >
          <span className="inline-flex items-center gap-2">
            {theme === "light" ? (
              <svg aria-hidden="true" className="w-3.5 h-3.5 text-teal-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            ) : (
              <svg aria-hidden="true" className="w-3.5 h-3.5 text-teal-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
            <span>{theme === "light" ? "Light Spatial" : "Dark Spatial"}</span>
          </span>
          <span className="font-mono text-[11px] uppercase tracking-wider text-spatial-accent">
            {theme === "light" ? "Day" : "Night"}
          </span>
        </button>

        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/10">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-spatial-ink truncate">
              {user?.username ?? "Guest"}
            </p>
            <p className="text-[11px] text-spatial-muted truncate">
              Session active
            </p>
          </div>
          <Badge variant="secondary" className="text-[10px] shrink-0">
            {user?.role ?? "guest"}
          </Badge>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3.5 min-h-[42px] text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 rounded-xl transition-colors duration-micro"
        >
          <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
          Sign out
        </button>
      </div>
    </div>
  )
}

interface HeaderProps {
  title: string
  subtitle?: string
  mobileNavOpen?: boolean
  menuButtonRef?: React.RefObject<HTMLButtonElement>
  onOpenMenu?: () => void
  actions?: React.ReactNode
}

export function Header({
  title,
  subtitle,
  mobileNavOpen = false,
  menuButtonRef,
  onOpenMenu,
  actions,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 material-ambient border-x-0 border-t-0 px-4 sm:px-6 py-3.5">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {onOpenMenu && (
            <button
              ref={menuButtonRef}
              type="button"
              onClick={onOpenMenu}
              aria-expanded={mobileNavOpen}
              aria-controls="mobile-nav-drawer"
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl material-frosted text-spatial-ink shrink-0"
            >
              <svg aria-hidden="true" className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <line x1="4" y1="7" x2="20" y2="7" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="17" x2="20" y2="17" />
              </svg>
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-spatial-ink truncate">
              {title}
            </h1>
            {subtitle && (
              <p className="text-xs sm:text-sm text-spatial-secondary truncate">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </header>
  )
}

interface AppShellProps {
  title: string
  subtitle?: string
  boundaryText?: string
  headerActions?: React.ReactNode
  children: React.ReactNode
}

export function AppShell({
  title,
  subtitle,
  boundaryText = "PROTOTYPE v0.2 — Synthetic Data Only — Not a Government of India system.",
  headerActions,
  children,
}: AppShellProps) {
  const { user, isAuthenticated, isHydrated, logout } = useAuth()
  const router = useRouter()
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false)
  const drawerRef = React.useRef<HTMLDivElement | null>(null)
  const menuButtonRef = React.useRef<HTMLButtonElement | null>(null)

  const handleLogout = React.useCallback(() => {
    logout()
    router.replace("/login")
  }, [logout, router])

  React.useEffect(() => {
    if (isHydrated && !isAuthenticated) {
      router.replace("/login")
    }
  }, [isHydrated, isAuthenticated, router])

  React.useEffect(() => {
    if (!mobileNavOpen) return
    const firstLink = drawerRef.current?.querySelector<HTMLElement>("a, button")
    firstLink?.focus()

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileNavOpen(false)
        menuButtonRef.current?.focus()
        return
      }
      if (e.key === "Tab" && drawerRef.current) {
        const focusables = drawerRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        )
        if (focusables.length === 0) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [mobileNavOpen])

  if (!isHydrated || !isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="rounded-2xl material-frosted px-6 py-4 text-sm text-spatial-secondary">
          Verifying prototype session…
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:material-crystal focus:text-sm focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 z-30 w-64">
        <Sidebar user={user} onLogout={handleLogout} />
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileNavOpen && (
        <div
          id="mobile-nav-drawer"
          className="lg:hidden fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => {
              setMobileNavOpen(false)
              menuButtonRef.current?.focus()
            }}
          />
          <div ref={drawerRef} className="relative z-10 h-full animate-spatial-enter">
            <Sidebar
              user={user}
              onLogout={handleLogout}
              onNavigate={() => setMobileNavOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Main content area offset cleanly on desktop */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        <div
          role="note"
          className="px-4 sm:px-6 py-2 text-xs font-medium border-b border-amber-500/25 bg-amber-500/10 text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2"
        >
          <span>{boundaryText}</span>
          <span className="hidden sm:inline font-mono text-[11px] opacity-80">
            SYNTHETIC BOUNDARY
          </span>
        </div>

        <Header
          title={title}
          subtitle={subtitle}
          mobileNavOpen={mobileNavOpen}
          menuButtonRef={menuButtonRef}
          onOpenMenu={() => setMobileNavOpen(true)}
          actions={headerActions}
        />

        <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  )
}
