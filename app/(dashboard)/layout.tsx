"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import SidebarContainer from "./_components/SidebarContainer/SidebarContainer";
import TopbarNav from "./_components/TopbarNav/TopbarNav";
import AppRail from "./_components/AppShell/AppRail";

export default function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const pathname = usePathname();
  const isSettingsRoute = pathname.includes("/setting");
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setIsSidebarOpen(false);
    }
  }, []);

  return (
    <div data-testid="app-shell" className="flex flex-col h-screen w-full bg-cu-shell text-cu-text overflow-hidden">
      <TopbarNav
        onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
      />

      <div className="relative flex flex-1 min-h-0 min-w-0">
        <AppRail
          isSidebarOpen={isSidebarOpen}
          onExpandSidebar={() => setIsSidebarOpen(true)}
        />

        {!isSettingsRoute && (
          <SidebarContainer
            isOpen={isSidebarOpen}
            onClose={() => setIsSidebarOpen(false)}
          />
        )}

        <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-cu-page overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
