"use client";

import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type UserSettings = {
  defaultAgentId?: string;
  theme?: "light" | "dark" | "system";
};

type Agent = { id: string; name: string };

export default function SettingsPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [settings, setSettings] = useState<UserSettings>({});
  const [agents, setAgents] = useState<Agent[]>([]);
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    Promise.all([
      fetch("/api/settings").then((r) => r.json()),
      fetch("/api/agents").then((r) => r.json()),
    ])
      .then(([userData, agentData]) => {
        setName(userData.name ?? "");
        setEmail(userData.email ?? "");
        setSettings(userData.settings ?? {});
        setAgents(agentData ?? []);
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSave() {
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, settings }),
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center rounded-2xl bg-background p-12 text-muted-foreground shadow-panel">
        Loading settings...
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto rounded-none md:rounded-2xl bg-background p-4 md:p-6 shadow-panel">
      <div className="mx-auto max-w-xl">
      <h1 className="mb-6 text-xl font-bold">Settings</h1>

      <div className="space-y-6">
        {/* Profile */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Profile
          </h2>
          <div>
            <label className="mb-1 block text-sm font-medium">Name</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Email</label>
            <Input value={email} disabled />
            <p className="mt-1 text-xs text-muted-foreground">
              Email cannot be changed
            </p>
          </div>
        </section>

        {/* Theme */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Appearance
          </h2>
          <div className="flex gap-2">
            {(["system", "light", "dark"] as const).map((theme) => (
              <button
                key={theme}
                onClick={() =>
                  setSettings({ ...settings, theme })
                }
                className={`rounded-md border px-4 py-2 text-sm capitalize transition-colors ${
                  (settings.theme ?? "system") === theme
                    ? "border-primary bg-primary text-primary-foreground"
                    : "hover:bg-muted"
                }`}
              >
                {theme}
              </button>
            ))}
          </div>
        </section>

        {/* Default Agent */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Default Agent
          </h2>
          {agents.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No agents available.
            </p>
          ) : (
            <select
              value={settings.defaultAgentId ?? ""}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  defaultAgentId: e.target.value || undefined,
                })
              }
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">None (always ask)</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
        </section>

        <Button onClick={handleSave} className="w-full">
          {saved ? "Saved!" : "Save Settings"}
        </Button>

        {/* Danger Zone */}
        <section className="space-y-3 pt-4 border-t">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-destructive">
            Account
          </h2>
          <Button
            variant="destructive"
            onClick={() => signOut({ callbackUrl: "/login" })}
          >
            Sign Out
          </Button>
        </section>
      </div>
      </div>
    </div>
  );
}
