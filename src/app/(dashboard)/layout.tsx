import { Suspense } from "react";
import { AppShell } from "@/components/shared/AppShell";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--background)]" />}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
