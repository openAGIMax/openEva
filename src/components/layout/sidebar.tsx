"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  LayoutDashboard,
  Bot,
  Wrench,
  BookOpen,
  Database,
  Plug,
  Settings,
  FolderOpen,
  Clock,
  Menu,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

function Logo() {
  return (
    <svg
      width="140"
      height="28"
      viewBox="0 0 140 28"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="openEva"
    >
      {/* "o" mark — rounded square 2x */}
      <rect x="0" y="0" width="28" height="28" rx="9" fill="currentColor" opacity="0.12" />
      <rect x="4" y="4" width="20" height="20" rx="6" fill="currentColor" opacity="0.25" />
      <rect x="8" y="8" width="12" height="12" rx="4" fill="currentColor" />
      {/* "openEva" text */}
      <text
        x="34"
        y="20"
        fontFamily="ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
        fontSize="18"
        fontWeight="600"
        letterSpacing="-0.4"
        fill="currentColor"
      >
        <tspan fontWeight="400">open</tspan>
        <tspan fontWeight="700">Eva</tspan>
      </text>
    </svg>
  );
}

const navItems = [
  { href: "/home", label: "Home", icon: Home },
  { href: "/chat", label: "Workspace", icon: LayoutDashboard },
  { href: "/agents", label: "Agents", icon: Bot },
  { href: "/files", label: "Files", icon: FolderOpen },
  { href: "/cron", label: "Cron", icon: Clock },
  { href: "/tools", label: "Tools", icon: Wrench },
  { href: "/skills", label: "Skills", icon: BookOpen },
  { href: "/memory", label: "Memory", icon: Database },
  { href: "/mcp", label: "MCP", icon: Plug },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      {/* Hamburger button — mobile only */}
      <button
        onClick={() => setMobileOpen(true)}
        className="fixed left-3 top-3 z-50 flex h-9 w-9 items-center justify-center rounded-lg bg-background shadow-sm border border-border/60 md:hidden"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Backdrop overlay — mobile only */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Desktop sidebar */}
      <aside className="hidden md:flex w-56 shrink-0 flex-col">
        <div className="flex h-14 items-center px-5">
          <Link href="/chat" className="flex cursor-pointer text-foreground">
            <Logo />
          </Link>
        </div>
        <nav className="flex-1 space-y-0.5 px-3 pb-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                  isActive
                    ? "bg-primary/10 text-primary font-medium"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      {/* Mobile sidebar drawer */}
      {mobileOpen && (
        <aside className="fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-background shadow-xl animate-slide-in-left md:hidden">
          <div className="flex h-14 items-center justify-between px-5">
            <Link
              href="/chat"
              className="flex cursor-pointer text-foreground"
              onClick={() => setMobileOpen(false)}
            >
              <Logo />
            </Link>
            <button
              onClick={() => setMobileOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-muted"
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <nav className="flex-1 space-y-0.5 px-3 pb-3">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                    isActive
                      ? "bg-primary/10 text-primary font-medium"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </aside>
      )}
    </>
  );
}
