import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SettingsProvider } from "@/contexts/SettingsContext";
import { AppShell } from "@/components/layout/AppShell";
import { pdseBackendUrl } from "@/lib/server/pdse";
import "./globals.css";
export const metadata: Metadata = {
  title: "3D-VisualPanel",
  description: "A focused workbench for 3D-PDSE body keypoint playback.",
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SettingsProvider serviceUrl={pdseBackendUrl()}>
          <AppShell>{children}</AppShell>
        </SettingsProvider>
      </body>
    </html>
  );
}
