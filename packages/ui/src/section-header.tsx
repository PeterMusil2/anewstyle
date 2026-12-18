import type { ReactNode } from "react";
import { sectionClasses, sectionIntroClass, sectionTitleClass, type SectionLayout } from "./section-classes";

interface Props {
  title: string;
  eyebrow?: string;
  as?: "h1" | "h2";
  layout?: SectionLayout;
  id?: string;
  className?: string;
  children?: ReactNode;
}

export function SectionHeader({ title, eyebrow, as: Heading = "h2", layout = "center", id, className, children }: Props) {
  return (
    <header className={sectionClasses(layout, className)}>
      <div className="flex flex-col gap-4">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <Heading id={id} className={sectionTitleClass}>{title}</Heading>
      </div>
      {children ? <div className={sectionIntroClass}>{children}</div> : null}
    </header>
  );
}
