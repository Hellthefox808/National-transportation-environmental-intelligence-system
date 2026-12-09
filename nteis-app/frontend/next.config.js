/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: "standalone",
  turbopack: {
    root: __dirname,
  },
  async rewrites() {
    // Only use edge-level Next.js rewrites when explicitly requested via BACKEND_API_ORIGIN.
    // Otherwise /api/v1/* routes through src/app/api/v1/[...path]/route.ts, which proxies to
    // BACKEND_INTERNAL_URL when reachable and falls back cleanly to Supabase serverless.
    const apiOrigin = process.env.BACKEND_API_ORIGIN
    if (apiOrigin) {
      const normalized = apiOrigin.replace(/\/+$/, "")
      return [
        {
          source: "/api/v1/:path*",
          destination: `${normalized}/api/v1/:path*`,
        },
      ]
    }
    return []
  },
}

module.exports = nextConfig
