export type SectionLayout = "center" | "split" | "left";

const layouts: Record<SectionLayout, string> = {
  center: "mx-auto flex max-w-3xl flex-col items-center gap-5 text-center",
  left: "flex max-w-3xl flex-col gap-5",
  split: "grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-end lg:gap-16",
};

export function sectionClasses(layout: SectionLayout, className?: string) {
  return ["reveal", layouts[layout], className].filter(Boolean).join(" ");
}

export const sectionTitleClass = "section-title font-display text-[2.125rem] leading-[1.05] font-black tracking-display uppercase sm:text-5xl lg:text-[3.25rem]";
export const sectionIntroClass = "section-intro flex flex-col gap-4 text-base leading-relaxed text-fg-soft lg:text-[1.0625rem]";
