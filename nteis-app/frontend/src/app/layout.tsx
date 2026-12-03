import type { Metadata } from "next"
import { Inter, JetBrains_Mono } from "next/font/google"
import "./globals.css"
import { AuthProvider } from "@/contexts/auth-context"
import { ExperienceProvider } from "@/contexts/experience-context"
import { SpatialBackdrop } from "@/components/spatial/spatial-backdrop"

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
})

export const metadata: Metadata = {
  title: "NTEIS — National Transportation Environmental Intelligence System",
  description: "Prototype v0.1 — Synthetic Data Only — Not a Government System",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="font-sans antialiased bg-spatial-bg text-spatial-ink min-h-screen selection:bg-teal-500/20">
        <ExperienceProvider>
          <AuthProvider>
            <SpatialBackdrop />
            <div className="relative z-20 min-h-screen">{children}</div>
          </AuthProvider>
        </ExperienceProvider>
      </body>
    </html>
  )
}
