/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: "standalone",
  turbopack: {
    root: __dirname,
  },
  async rewrites() {
    const explicitBackend =
      process.env.BACKEND_INTERNAL_URL || process.env.BACKEND_API_ORIGIN
    if (explicitBackend) {
      const normalized = explicitBackend.replace(/\/+$/, "")
      return [
        {
          source: "/api/v1/:path*",
          destination: `${normalized}/api/v1/:path*`,
        },
      ]
    }
    // In Vercel serverless deployments without an external FastAPI URL, route /api/v1/* natively.
    if (process.env.VERCEL === "1" || process.env.VERCEL === "true") {
      return []
    }
    return [
      {
        source: "/api/v1/:path*",
        destination: "http://localhost:8000/api/v1/:path*",
      },
    ]
  },
}

module.exports = nextConfig
