import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          DEFAULT: "#1c1917",
          muted: "#57534e",
        },
        paper: {
          DEFAULT: "#f6f4ef",
          raised: "#fffcf7",
        },
        accent: {
          DEFAULT: "#0f766e",
          dark: "#115e59",
        },
      },
      fontFamily: {
        sans: [
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Helvetica",
          "Arial",
          "sans-serif",
        ],
        display: [
          "ui-serif",
          "Iowan Old Style",
          "Palatino",
          "Georgia",
          "serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
