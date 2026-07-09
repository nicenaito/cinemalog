import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/client/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        ink: "#101114",
        paper: "#f7f5ef",
        accent: "#e23d3d",
        gold: "#f2b84b"
      }
    }
  },
  plugins: []
} satisfies Config;
