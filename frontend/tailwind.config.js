/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["DM Sans", "sans-serif"],
        display: ["Manrope", "sans-serif"],
      },
      colors: {
        ink: "#202b28",
        moss: "#176b57",
        mist: "#f4f5f1",
        line: "#e7e9e3",
      },
    },
  },
  plugins: [],
};
