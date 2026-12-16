/** @type {import('tailwindcss').Config} */
// Rent Hub — "Editorial Light" tokens (docs/v3/DESIGN_SYSTEM_V3.md).
// Light, photographic, confident. No navy, no neon, no glass.
export default {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#0B0B0C",
        "ink-soft": "#43434A",
        muted: "#686870",
        line: "#E9E7E2",
        paper: "#FFFFFF",
        mist: "#F6F5F2",
        "mist-2": "#EFEDE8",
        pink: {
          DEFAULT: "#D6157F",
          deep: "#A80E5C",
          soft: "#FFE4F3",
        },
        green: {
          DEFAULT: "#0B9E6F",
          soft: "#E7F6F0",
        },
        amber: {
          DEFAULT: "#8A5A0F",
          soft: "#FBF2E2",
        },
        red: {
          DEFAULT: "#C62E35",
          soft: "#FDECEC",
        },
        black: "#0B0B0C",
      },
      fontFamily: {
        sans: ["Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        display: ["Archivo", "Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        logo: ["Poppins", "Archivo", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      borderRadius: {
        input: "10px",
        card: "16px",
        sheet: "20px",
        hero: "24px",
      },
      boxShadow: {
        sm: "0 1px 2px rgba(11,11,12,.06)",
        md: "0 10px 30px rgba(11,11,12,.08)",
        lg: "0 24px 60px rgba(11,11,12,.12)",
      },
      maxWidth: {
        container: "1240px",
      },
      letterSpacing: {
        wordmark: "-0.035em",
      },
      keyframes: {
        "fade-up": {
          from: { opacity: "0", transform: "translateY(10px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "sheet-up": {
          from: { opacity: "0", transform: "translateY(24px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
      },
      animation: {
        "fade-up": "fade-up .35s cubic-bezier(.2,.7,.2,1) both",
        "sheet-up": "sheet-up .28s cubic-bezier(.2,.7,.2,1) both",
        "fade-in": "fade-in .2s ease both",
      },
    },
  },
  plugins: [],
};
