/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: "#252B24",
          soft: "#354232",
          softer: "#4B5843",
        },
        paper: "#F6F3EB",
        mist: "#EEEEDE",
        mist2: "#F2E7D5",
        pink: {
          DEFAULT: "#B9471C",
          dark: "#923315",
          light: "#EFB18F",
        },
        amber: {
          DEFAULT: "#F0AC3D",
          dark: "#DA9526",
        },
        muted: "#62685D",
      },
      fontFamily: {
        display: ["Fraunces", "serif"],
        body: ["Inter", "sans-serif"],
        mono: ['"IBM Plex Mono"', "monospace"],
      },
      keyframes: {
        "bracket-pulse": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.4" },
        },
        "scan-sweep": {
          "0%": { transform: "translateY(-100%)" },
          "100%": { transform: "translateY(100%)" },
        },
      },
      animation: {
        "bracket-pulse": "bracket-pulse 1.6s ease-in-out infinite",
        "scan-sweep": "scan-sweep 1.8s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
