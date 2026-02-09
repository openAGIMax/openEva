"use client";

import { useEffect, useState, useRef } from "react";
import { cn } from "@/lib/utils";
import { SandboxFilePanel } from "./sandbox-file-panel";

type SandboxStatus = {
  type: "local" | "cloudflare";
  status: "ready" | "error";
  fileCount: number;
  error?: string;
};

type State = "checking" | "ready" | "error" | "unconfigured";

export function SandboxIndicator() {
  const [state, setState] = useState<State>("checking");
  const [info, setInfo] = useState<SandboxStatus | null>(null);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/sandbox-status")
      .then((r) => {
        if (!r.ok) throw new Error("fetch failed");
        return r.json();
      })
      .then((data: SandboxStatus) => {
        setInfo(data);
        setState(data.status === "ready" ? "ready" : "error");
      })
      .catch(() => {
        setState("unconfigured");
      });
  }, []);

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const dotColor = {
    checking: "bg-yellow-500",
    ready: "bg-green-500",
    error: "bg-red-500",
    unconfigured: "bg-gray-400",
  }[state];

  const shouldPulse = state === "checking" || state === "ready";

  return (
    <div className="relative" ref={containerRef}>
      <button
        onClick={() => setOpen(!open)}
        className={cn(
          "flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
          "hover:bg-muted",
          open && "bg-muted",
        )}
      >
        <span className="relative flex h-2 w-2">
          {shouldPulse && (
            <span
              className={cn(
                "absolute inline-flex h-full w-full animate-ping rounded-full opacity-75",
                dotColor,
              )}
            />
          )}
          <span
            className={cn("relative inline-flex h-2 w-2 rounded-full", dotColor)}
          />
        </span>
        <span className="text-muted-foreground">Sandbox</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 md:absolute md:inset-auto md:right-0 md:top-full md:z-50 md:mt-1 md:bg-transparent md:p-0">
          <SandboxFilePanel
            type={info?.type ?? "local"}
            onClose={() => setOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
