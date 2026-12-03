/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class", '[data-theme="dark"]'],
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      colors: {
        spatial: {
          bg: "var(--spatial-bg)",
          elevated: "var(--spatial-bg-elevated)",
          ink: "var(--spatial-ink)",
          secondary: "var(--spatial-ink-secondary)",
          muted: "var(--spatial-ink-muted)",
          accent: "var(--spatial-accent)",
          "accent-strong": "var(--spatial-accent-strong)",
        },
      },
      transitionDuration: {
        instant: "var(--motion-instant)",
        micro: "var(--motion-micro)",
        standard: "var(--motion-standard)",
        smooth: "var(--motion-smooth)",
        spatial: "var(--motion-spatial)",
        cinematic: "var(--motion-cinematic)",
      },
    },
  },
  plugins: [],
}
