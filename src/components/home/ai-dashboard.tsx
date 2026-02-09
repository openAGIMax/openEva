"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { MessageSquare, RotateCcw } from "lucide-react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface DashboardData {
  identity: {
    name: string;
    platform: string;
    tagline: string;
    style: string;
    privacy: string;
  };
  soul: {
    personality: string[];
    communicationStyle: string[];
    boundaries: string[];
  };
  user: {
    language: string;
    role: string;
    focus: string;
    workStyle: string;
  };
  stats: {
    memoryFiles: number;
    totalMemoryLines: number;
    sessionCount: number;
  };
}

// ---------------------------------------------------------------------------
// CountUp hook
// ---------------------------------------------------------------------------

function useCountUp(end: number, duration = 1200): number {
  const [val, setVal] = useState(0);
  const raf = useRef(0);
  useEffect(() => {
    if (end === 0) { setVal(0); return; }
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min((now - t0) / duration, 1);
      setVal(Math.floor(end * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [end, duration]);
  return val;
}

function StatValue({ value, label, delay = 0 }: { value: number; label: string; delay?: number }) {
  const [active, setActive] = useState(false);
  useEffect(() => { const t = setTimeout(() => setActive(true), delay); return () => clearTimeout(t); }, [delay]);
  const display = useCountUp(active ? value : 0);
  return (
    <div className="flex flex-col items-center">
      <span className="font-mono text-lg font-bold tabular-nums text-foreground">{display}</span>
      <span className="mt-0.5 text-[9px] uppercase tracking-wider text-muted-foreground">{label}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function AIDashboard({ data, onReset }: { data: DashboardData; onReset: () => void }) {
  const { identity, soul, user, stats } = data;

  // Summarize each section into one sentence
  const personalitySummary = soul.personality.length > 0
    ? soul.personality.join("，") + "。"
    : "简洁务实，主动诚实。";

  const userSummary = [
    user.language && `${user.language}用户`,
    user.role,
    user.focus && `专注 ${user.focus}`,
    user.workStyle && `风格${user.workStyle}`,
  ].filter(Boolean).join("，") + "。";

  const identitySummary = [
    identity.style && `风格${identity.style}`,
    identity.privacy,
  ].filter(Boolean).join("。") + (identity.privacy?.endsWith("。") ? "" : "。");

  return (
    <div className="relative flex h-full items-center justify-center overflow-hidden bg-background md:rounded-2xl shadow-panel">
      {/* Reset */}
      <button
        onClick={onReset}
        className="absolute right-4 top-4 z-20 inline-flex h-7 items-center gap-1 rounded-full border border-border px-3 text-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <RotateCcw className="h-3 w-3" />
        Reset
      </button>

      {/* Main: left + right */}
      <div className="relative z-10 flex w-full max-w-4xl flex-col items-center gap-10 px-6 py-10 md:flex-row md:items-center md:gap-16 md:px-12">

        {/* ──── LEFT: Core ──── */}
        <div className="flex shrink-0 flex-col items-center gap-5 md:w-[200px]">
          {/* Reactor */}
          <div className="relative flex items-center justify-center" style={{ width: 150, height: 150 }}>
            <div className="hud-pulse-ring absolute inset-0 rounded-full border border-border" />
            <div className="hud-pulse-ring hud-pulse-ring--delayed absolute -inset-2 rounded-full border border-border/50" />
            <div className="absolute inset-1.5 rounded-full border border-border/80" />
            <div className="absolute inset-3 rounded-full border border-border/30" />

            <div className="hud-rotate absolute -inset-1 text-muted-foreground">
              <svg viewBox="0 0 166 166" className="h-full w-full">
                <circle cx="83" cy="83" r="79" fill="none" stroke="currentColor" strokeOpacity="0.15" strokeWidth="1" strokeDasharray="6 14" />
              </svg>
            </div>

            <div className="relative flex flex-col items-center text-center">
              <h1 className="text-xl font-bold tracking-wide text-foreground">{identity.name}</h1>
              <span className="mt-0.5 text-[9px] uppercase tracking-[0.25em] text-muted-foreground">{identity.platform}</span>
            </div>
          </div>

          {/* Green status */}
          <div className="flex items-center gap-1.5">
            <span className="hud-status-dot relative h-1.5 w-1.5 rounded-full bg-green-500" />
            <span className="text-[10px] uppercase tracking-widest text-green-600 dark:text-green-400">Online</span>
          </div>

          {/* Stats */}
          <div className="flex gap-5">
            <StatValue value={stats.memoryFiles} label="Memories" delay={300} />
            <StatValue value={stats.totalMemoryLines} label="Lines" delay={500} />
            <StatValue value={stats.sessionCount} label="Sessions" delay={700} />
          </div>
        </div>

        {/* ──── RIGHT: 3 sentences ──── */}
        <div className="hud-fade-in flex min-w-0 flex-1 flex-col gap-5" style={{ animationDelay: "0.15s" }}>

          <p className="text-sm leading-relaxed text-muted-foreground">
            <span className="text-foreground font-medium">Personality</span>
            <span className="mx-1.5 text-border">—</span>
            {personalitySummary}
          </p>

          <div className="h-px bg-border/60" />

          <p className="text-sm leading-relaxed text-muted-foreground">
            <span className="text-foreground font-medium">User</span>
            <span className="mx-1.5 text-border">—</span>
            {userSummary}
          </p>

          <div className="h-px bg-border/60" />

          <p className="text-sm leading-relaxed text-muted-foreground">
            <span className="text-foreground font-medium">Identity</span>
            <span className="mx-1.5 text-border">—</span>
            {identitySummary}
          </p>

          <div className="h-px bg-border/60" />

          <div className="pt-1">
            <Link
              href="/chat"
              className="inline-flex h-9 items-center gap-2 rounded-full border border-border px-6 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Start Chat
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
