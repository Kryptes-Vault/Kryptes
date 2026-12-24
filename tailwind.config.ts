import type { Config } from "tailwindcss";

const color = (name: string) => `hsl(var(--${name}))`;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        border: color("border"),
        ring: color("ring"),
        background: color("background"),
        foreground: color("foreground"),
        muted: { foreground: color("muted-foreground") },
        accent: { DEFAULT: color("accent"), foreground: color("accent-foreground") },
        card: { DEFAULT: color("card"), foreground: color("card-foreground") },
      },
      borderRadius: { lg: "var(--radius)", md: "calc(var(--radius) - 2px)", sm: "calc(var(--radius) - 4px)" },
    },
  },
} satisfies Config;
