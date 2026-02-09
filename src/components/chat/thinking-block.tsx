"use client";

import { useState } from "react";

export function ThinkingBlock({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="my-2 rounded-md border border-dashed border-muted-foreground/30 bg-muted/30 p-3">
      <button
        className="flex w-full items-center gap-2 text-xs text-muted-foreground"
        onClick={() => setExpanded(!expanded)}
      >
        <span>Thinking</span>
        <span>{expanded ? "▼" : "▶"}</span>
      </button>
      {expanded && (
        <p className="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">
          {text}
        </p>
      )}
    </div>
  );
}
