export type ButtonVariant = "primary" | "outline" | "transparent" | "ghost" | "link";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "group/btn inline-flex items-center justify-center gap-2.5 whitespace-nowrap text-center font-extrabold uppercase tracking-caps no-underline transition-colors duration-200 ease-out-soft cursor-pointer disabled:cursor-wait disabled:opacity-60";

const sizes: Record<ButtonSize, string> = {
  md: "min-h-13 px-7 text-sm",
  lg: "min-h-15 px-7 text-sm",
  sm: "min-h-11 px-5 text-xs",
};

const variants: Record<ButtonVariant, string> = {
  primary:
    "border border-gold bg-gold text-ink hover:border-gold-light hover:bg-gold-light",
  outline:
    "border border-gold text-gold hover:bg-gold hover:text-ink",
  transparent:
    "border border-line-bold bg-transparent text-fg hover:border-gold hover:bg-gold hover:text-ink",
  ghost:
    "border border-line-bold text-fg hover:border-fg",
  link: "min-h-11 px-0! text-gold hover:text-gold-light",
};

export function buttonClasses(variant: ButtonVariant, size: ButtonSize, className?: string) {
  return [base, sizes[size], variants[variant], className].filter(Boolean).join(" ");
}
