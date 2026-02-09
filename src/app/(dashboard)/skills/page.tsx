"use client";

import { useState, useCallback, useEffect } from "react";
import { FileBrowser } from "@/components/file-browser";
import { Button } from "@/components/ui/button";
import { GitBranch, Trash2, Loader2 } from "lucide-react";

type SkillEntry = {
  name: string;
  description?: string;
};

export default function SkillsPage() {
  const [gitUrl, setGitUrl] = useState("");
  const [cloning, setCloning] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [skills, setSkills] = useState<SkillEntry[]>([]);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const fetchSkills = useCallback(async () => {
    try {
      const res = await fetch("/api/skills");
      const data = await res.json();
      setSkills(data ?? []);
    } catch {
      setSkills([]);
    }
  }, []);

  useEffect(() => {
    fetchSkills();
  }, [fetchSkills, refreshKey]);

  async function handleClone() {
    const url = gitUrl.trim();
    if (!url) return;

    setCloning(true);
    setError("");
    setSuccess("");

    try {
      const res = await fetch("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Clone failed");
      } else {
        setSuccess(`Skill "${data.cloned}" installed successfully`);
        setGitUrl("");
        setRefreshKey((k) => k + 1);
      }
    } catch {
      setError("Clone failed");
    } finally {
      setCloning(false);
    }
  }

  async function handleDelete(name: string) {
    if (!confirm(`Delete skill "${name}"? This cannot be undone.`)) return;

    setDeleting(name);
    setError("");
    setSuccess("");

    try {
      const res = await fetch("/api/skills", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Delete failed");
      } else {
        setSuccess(`Skill "${name}" deleted`);
        setRefreshKey((k) => k + 1);
      }
    } catch {
      setError("Delete failed");
    } finally {
      setDeleting(null);
    }
  }

  return (
    <div className="h-full overflow-auto rounded-none md:rounded-2xl bg-background shadow-panel">
      <div className="p-6 space-y-6">
        {/* Git clone section */}
        <div>
          <h1 className="text-xl font-bold mb-4">Skills</h1>
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="https://github.com/user/skill-repo.git"
              value={gitUrl}
              onChange={(e) => setGitUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !cloning) handleClone();
              }}
              className="flex-1 rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
              disabled={cloning}
            />
            <Button
              size="sm"
              disabled={cloning || !gitUrl.trim()}
              onClick={handleClone}
            >
              {cloning ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <GitBranch className="mr-1.5 h-3.5 w-3.5" />
              )}
              {cloning ? "Cloning..." : "Clone"}
            </Button>
          </div>
          {error && (
            <p className="mt-2 text-sm text-destructive">{error}</p>
          )}
          {success && (
            <p className="mt-2 text-sm text-green-600 dark:text-green-400">
              {success}
            </p>
          )}
        </div>

        {/* Installed skills list */}
        {skills.length > 0 && (
          <div>
            <h2 className="text-sm font-medium text-muted-foreground mb-2">
              Installed Skills
            </h2>
            <div className="rounded-md border divide-y">
              {skills.map((skill) => (
                <div
                  key={skill.name}
                  className="flex items-center justify-between px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">
                      {skill.name}
                    </p>
                    {skill.description && (
                      <p className="text-xs text-muted-foreground truncate">
                        {skill.description}
                      </p>
                    )}
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive shrink-0 ml-2"
                    disabled={deleting === skill.name}
                    onClick={() => handleDelete(skill.name)}
                  >
                    {deleting === skill.name ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* File browser for viewing skill files (read-only, no upload) */}
      <FileBrowser root="skills" title="Skill Files" />
    </div>
  );
}
