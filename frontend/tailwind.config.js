/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "Segoe UI", "sans-serif"],
        display: ["Inter", "Segoe UI", "sans-serif"],
      },
      colors: {
        ink: "var(--app-text)",
        moss: "var(--app-accent)",
        mist: "var(--app-canvas)",
        line: "var(--app-line)",
      },
    },
  },
  plugins: [],
};
