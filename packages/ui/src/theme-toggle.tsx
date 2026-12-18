import { Button } from "./button";

export const themeStorageKey = "anewstyle:theme";

export function ThemeToggle({ label, theme, onChange }: { label: string; theme: "light" | "dark"; onChange: (theme: "light" | "dark") => void }) {
  return (
    <Button variant="ghost" size="sm" aria-pressed={theme === "light"} onPress={() => onChange(theme === "dark" ? "light" : "dark")}>
      {label}
    </Button>
  );
}
