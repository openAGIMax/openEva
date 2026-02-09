"use client";

import { useEffect, useRef } from "react";
import { Monitor } from "lucide-react";
import { cn } from "@/lib/utils";
import { BrowserPanel } from "./browser-panel";

type BrowserState = {
  sessionId: string;
  url: string;
  title: string;
  screenshot: string;
};

type BrowserIndicatorProps = {
  browserState: BrowserState | null;
  showBrowser: boolean;
  onToggle: () => void;
};

export function BrowserIndicator({
  browserState,
  showBrowser,
  onToggle,
}: BrowserIndicatorProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        if (showBrowser) onToggle();
      }
    }
    if (showBrowser) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showBrowser, onToggle]);

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={onToggle}
        className={cn(
          "flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
          "hover:bg-muted",
          showBrowser && "bg-muted",
        )}
      >
        <Monitor className="h-3.5 w-3.5 text-muted-foreground" />
        {browserState && (
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-500 opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-green-500" />
          </span>
        )}
        <span className="text-muted-foreground">Browser</span>
      </button>

      {showBrowser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 md:absolute md:inset-auto md:right-0 md:top-full md:mt-1 md:flex md:bg-transparent md:p-0">
          {browserState ? (
            <BrowserPanel
              sessionId={browserState.sessionId}
              url={browserState.url}
              title={browserState.title}
              screenshot={browserState.screenshot}
              onClose={onToggle}
              mode="popup"
            />
          ) : (
            <div className="flex h-[280px] w-full max-w-[420px] flex-col items-center justify-center rounded-lg border bg-background shadow-lg">
              <Monitor className="h-10 w-10 text-muted-foreground/40" />
              <p className="mt-3 text-sm font-medium text-muted-foreground">
                No active browser session
              </p>
              <p className="mt-1 text-xs text-muted-foreground/60">
                Use the browser tool to open a page
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
