import type { Metadata } from "next";
import { SettingsForm } from "@/components/settings/SettingsForm";
export const metadata: Metadata = { title: "Settings · 3D-VisualPanel" };
export default function SettingsPage() {
  return <SettingsForm />;
}
