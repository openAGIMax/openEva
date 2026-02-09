"use client";

import { useEffect, useState, useCallback } from "react";
import { BootstrapWizard } from "@/components/home/bootstrap-wizard";
import { AIDashboard } from "@/components/home/ai-dashboard";

type BootstrapResponse = {
  needsBootstrap: boolean;
  bootstrapContent?: string;
  dashboard?: {
    identity: { name: string; platform: string; tagline: string; style: string; privacy: string };
    soul: { personality: string[]; communicationStyle: string[]; boundaries: string[] };
    user: { language: string; role: string; focus: string; workStyle: string };
    stats: { memoryFiles: number; totalMemoryLines: number; sessionCount: number };
  };
};

export default function HomePage() {
  const [data, setData] = useState<BootstrapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [forceWizard, setForceWizard] = useState(false);

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    setForceWizard(false);
    try {
      const res = await fetch("/api/bootstrap");
      const json = await res.json();
      setData(json);
    } catch (err) {
      console.error("Failed to fetch bootstrap status:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-muted-foreground">Loading...</p>
      </div>
    );
  }

  if (data?.needsBootstrap || forceWizard) {
    return <BootstrapWizard onComplete={fetchStatus} />;
  }

  if (data?.dashboard) {
    return <AIDashboard data={data.dashboard} onReset={() => setForceWizard(true)} />;
  }

  return (
    <div className="flex h-full items-center justify-center">
      <p className="text-sm text-muted-foreground">Something went wrong. Please refresh.</p>
    </div>
  );
}
