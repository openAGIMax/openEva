"use client";

import { useEffect, useState } from "react";

type ToolItem = {
  id: string;
  name: string;
  description: string;
  source: "builtin" | "mcp" | "custom";
  enabled: boolean;
  group: string;
};

export default function ToolsPage() {
  const [tools, setTools] = useState<ToolItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/tools")
      .then((r) => r.json())
      .then((data) => setTools(data ?? []))
      .finally(() => setLoading(false));
  }, []);

  const grouped = tools.reduce<Record<string, ToolItem[]>>((acc, t) => {
    const key = t.source;
    if (!acc[key]) acc[key] = [];
    acc[key].push(t);
    return acc;
  }, {});

  const sourceLabel: Record<string, string> = {
    builtin: "Built-in Tools",
    mcp: "MCP Tools",
    custom: "Custom Tools",
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center rounded-2xl bg-background p-12 text-muted-foreground shadow-panel">
        Loading tools...
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto rounded-none md:rounded-2xl bg-background p-4 md:p-6 shadow-panel">
      <div className="mx-auto max-w-3xl">
      <h1 className="mb-6 text-xl font-bold">Tools</h1>

      {tools.length === 0 ? (
        <p className="text-muted-foreground">No tools available.</p>
      ) : (
        <div className="space-y-6">
          {Object.entries(grouped).map(([source, items]) => (
            <section key={source}>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                {sourceLabel[source] ?? source}
              </h2>
              <div className="space-y-2">
                {items.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-start justify-between rounded-lg border p-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <code className="text-sm font-semibold">
                          {t.name}
                        </code>
                        <span
                          className={
                            t.enabled
                              ? "rounded bg-green-100 px-1.5 py-0.5 text-xs text-green-700 dark:bg-green-900/30 dark:text-green-400"
                              : "rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-500 dark:bg-gray-800 dark:text-gray-400"
                          }
                        >
                          {t.enabled ? "Enabled" : "Disabled"}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {t.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      </div>
    </div>
  );
}
