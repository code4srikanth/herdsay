import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // "Night in the shed" system — the only strong colour is each cow's collar light.
        ink: "#0A0D0C",
        surface: "#131816",
        surface2: "#1B211E",
        line: "#FFFFFF14",
        text: "#F4EFE6",
        muted: "#B4AE9F",
        faint: "#77736A",
        urgent: "#FF4D4F",
        watch: "#F5B13D",
        calm: "#3DDC97",
        checkcollar: "#8A8F98",
        earth: {
          50: "#faf6f0",
          100: "#f1e7d8",
          200: "#e2cdb0",
          300: "#cfae84",
          400: "#b98b5a",
          500: "#a2703f",
          600: "#875a33",
          700: "#6c462b",
          800: "#523625",
          900: "#3a271c",
        },
      },
      fontFamily: {
        sans: ["var(--font-inter)", "var(--font-deva)", "var(--font-telugu)", "ui-sans-serif", "system-ui", "sans-serif"],
      },
      keyframes: {
        // ±2° phone wiggle, 400ms of motion every 1.6s
        wiggle: {
          "0%, 25%, 100%": { transform: "rotate(0deg)" },
          "5%": { transform: "rotate(-2deg)" },
          "10%": { transform: "rotate(2deg)" },
          "15%": { transform: "rotate(-2deg)" },
          "20%": { transform: "rotate(2deg)" },
        },
        // expanding ring out of the Answer button / mic
        ringout: {
          "0%": { transform: "scale(1)", opacity: "0.5" },
          "100%": { transform: "scale(1.6)", opacity: "0" },
        },
        breathe: {
          "0%, 100%": { opacity: "0.35", transform: "scale(0.85)" },
          "50%": { opacity: "1", transform: "scale(1)" },
        },
        fadeup: {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        fadein: { "0%": { opacity: "0" }, "100%": { opacity: "1" } },
        glow: {
          "0%, 100%": { opacity: "0.55" },
          "50%": { opacity: "1" },
        },
        flash: {
          "0%": { filter: "brightness(1)" },
          "40%": { filter: "brightness(1.5)" },
          "100%": { filter: "brightness(1)" },
        },
      },
      animation: {
        wiggle: "wiggle 1.6s ease-in-out infinite",
        ringout: "ringout 1.4s ease-out infinite",
        "ringout-late": "ringout 1.4s ease-out 0.7s infinite",
        breathe: "breathe 3s ease-in-out infinite",
        fadeup: "fadeup 200ms ease-out both",
        fadein: "fadein 400ms ease-out both",
        glow: "glow 1.4s ease-in-out infinite",
        flash: "flash 300ms ease-out",
      },
    },
  },
  plugins: [],
};
export default config;
