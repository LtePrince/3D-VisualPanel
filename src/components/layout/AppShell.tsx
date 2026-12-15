"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
const PAGES = [
  { href: "/calibration", title: "Calibration", icon: "⊞" },
  { href: "/recording", title: "RGBD recording", icon: "◉" },
  { href: "/offline", title: "RGBD inference", icon: "▷" },
  { href: "/keypoints-display", title: "Keypoints display", icon: "⌘" },
  { href: "/skeleton-display", title: "Skeleton display", icon: "⬡" },
  { href: "/analysis", title: "Analysis", icon: "◈" },
  { href: "/resources", title: "Resources", icon: "▤" },
  { href: "/settings", title: "Settings", icon: "⚙" },
];
export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <div className="app-shell">
      <aside className="navigation">
        <Link
          href="/keypoints-display"
          className="brand"
          aria-label="3D-VisualPanel home"
        >
          3D<span>VP</span>
        </Link>
        <span className="nav-caption">WORKSPACE</span>
        <nav aria-label="Main navigation">
          {PAGES.map((page) => (
            <Link
              key={page.href}
              href={page.href}
              className={path === page.href ? "nav-link active" : "nav-link"}
            >
              <span aria-hidden>{page.icon}</span>
              {page.title}
            </Link>
          ))}
        </nav>
        <div className="nav-footer">
          <span className="status-dot" /> PDSE / RESEARCH
          <br />
          <small>RGBD · KEYPOINTS</small>
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <span className="breadcrumb">
            3D-VisualPanel <span>/</span>
            <strong>
              {PAGES.find((p) => p.href === path)?.title ?? "Workspace"}
            </strong>
          </span>
          <span className="version">
            LOCAL WORKBENCH <span>v0.1</span>
          </span>
        </header>
        {children}
      </div>
    </div>
  );
}
