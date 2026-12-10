import { Moon, Sun } from "lucide-react";
import { useTheme, type ThemeName } from "../theme";

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useTheme();

  if (compact) {
    const next: ThemeName = theme === "dark" ? "light" : "dark";
    return (
      <button
        type="button"
        className="tool-btn px-2.5"
        aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
        aria-pressed={theme === "dark"}
        onClick={() => setTheme(next)}
      >
        {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
        {theme === "dark" ? "Light" : "Dark"}
      </button>
    );
  }

  return (
    <div className="theme-switch" role="group" aria-label="Color theme">
      <button type="button" aria-pressed={theme === "light"} onClick={() => setTheme("light")}>
        <Sun size={12} /> Light
      </button>
      <button type="button" aria-pressed={theme === "dark"} onClick={() => setTheme("dark")}>
        <Moon size={12} /> Dark
      </button>
    </div>
  );
}
