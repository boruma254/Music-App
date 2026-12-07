/** @type {import('tailwindcss').Config} */

// Colours are CSS variables (RGB triplets, see styles/globals.css) so dark and
// light themes come from one definition and opacity modifiers like
// `bg-accent/20` still work.
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./hooks/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: token("canvas"), // app background
        surface: token("surface"), // sidebar, cards, player
        elevated: token("elevated"), // hover rows, inputs, menus
        line: token("line"), // borders and dividers
        fg: token("fg"), // primary text
        muted: token("muted"), // secondary text
        subtle: token("subtle"), // tertiary text, placeholders
        accent: {
          DEFAULT: token("accent"),
          fg: token("accent-fg"), // text on accent fills
          text: token("accent-text"), // accent-coloured text on canvas
        },
        danger: token("danger"),
        success: token("success"),
        warning: token("warning"),
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"],
      },
      keyframes: {
        eq: {
          "0%, 100%": { transform: "scaleY(0.3)" },
          "50%": { transform: "scaleY(1)" },
        },
        "fade-in": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        eq: "eq 0.9s ease-in-out infinite",
        "fade-in": "fade-in 0.25s ease-out",
      },
    },
  },
  plugins: [],
};
