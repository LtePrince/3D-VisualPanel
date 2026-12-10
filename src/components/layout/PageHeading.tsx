import type { ReactNode } from "react";

export function PageHeading({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="workspace-heading">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <div className="workspace-heading-line">
          <h1>
            {title}
            <span className="heading-dot">.</span>
          </h1>
          <p className="muted">{description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}
