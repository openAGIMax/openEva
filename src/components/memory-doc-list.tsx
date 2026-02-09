"use client";

import { useEffect, useState, useCallback } from "react";
import { Database, Trash2, ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

type MemoryDoc = {
  id: string;
  title: string;
  source: string;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
  texts: string[];
};

const SOURCE_LABELS: Record<string, string> = {
  "auto-extract": "Auto",
  "file-sync": "File Sync",
  upload: "Upload",
  text: "Text",
  url: "URL",
  session: "Session",
};

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function MemoryDocList() {
  const [docs, setDocs] = useState<MemoryDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const fetchDocs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/memory");
      const data = await res.json();
      setDocs(data ?? []);
    } catch {
      setDocs([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDocs();
  }, [fetchDocs]);

  function toggleExpand(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function deleteDoc(id: string) {
    if (!confirm("Delete this memory document?")) return;
    await fetch(`/api/memory/${id}`, { method: "DELETE" });
    setDocs((prev) => prev.filter((d) => d.id !== id));
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-muted-foreground">
        Loading...
      </div>
    );
  }

  if (docs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed py-12 text-muted-foreground">
        <Database className="mb-3 h-10 w-10 opacity-30" />
        <p className="text-sm">No memories in database yet</p>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {docs.map((doc) => {
        const isOpen = expanded.has(doc.id);
        const Chevron = isOpen ? ChevronDown : ChevronRight;
        return (
          <div key={doc.id} className="rounded-md border">
            <div
              className="flex cursor-pointer items-center gap-2 px-3 py-2 hover:bg-muted"
              onClick={() => toggleExpand(doc.id)}
            >
              <Chevron className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="flex-1 truncate text-sm font-medium">
                {doc.title}
              </span>
              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                {SOURCE_LABELS[doc.source] ?? doc.source}
              </span>
              <span className="text-xs text-muted-foreground">
                {doc.chunkCount ?? doc.texts.length} chunks
              </span>
              <span className="text-xs text-muted-foreground">
                {formatDate(doc.createdAt)}
              </span>
              <button
                className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteDoc(doc.id);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            {isOpen && doc.texts.length > 0 && (
              <div className="border-t bg-muted/30 px-4 py-3">
                {doc.texts.map((text, i) => (
                  <pre
                    key={i}
                    className={cn(
                      "whitespace-pre-wrap text-xs text-foreground/80",
                      i > 0 && "mt-2 border-t border-border/40 pt-2",
                    )}
                  >
                    {text}
                  </pre>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <div className="pt-1 text-xs text-muted-foreground">
        {docs.length} documents
      </div>
    </div>
  );
}
