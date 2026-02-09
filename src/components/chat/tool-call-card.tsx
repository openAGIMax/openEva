"use client";

import type { ToolCall } from "@/hooks/use-chat-stream";
import { Loader2, CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export function ToolCallCard({ toolCall }: { toolCall: ToolCall }) {
  return (
    <div className="my-1 rounded-md border bg-background/50 p-3 text-sm">
      <div className="flex items-center gap-2">
        {toolCall.status === "running" && (
          <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
        )}
        {toolCall.status === "completed" && (
          <CheckCircle2 className="h-4 w-4 text-green-500" />
        )}
        {toolCall.status === "error" && (
          <XCircle className="h-4 w-4 text-red-500" />
        )}
        <span className="font-mono font-medium">{toolCall.name}</span>
      </div>

      <details className="mt-1">
        <summary className="cursor-pointer text-xs text-muted-foreground">
          Parameters
        </summary>
        <pre className="mt-1 whitespace-pre-wrap break-all rounded bg-muted p-2 text-xs">
          {JSON.stringify(toolCall.args, null, 2)}
        </pre>
      </details>

      {toolCall.result != null && (
        <details className="mt-1" open>
          <summary className="cursor-pointer text-xs text-muted-foreground">
            Result
          </summary>
          <pre
            className={cn(
              "mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded p-2 text-xs",
              toolCall.status === "error"
                ? "bg-destructive/10 text-destructive"
                : "bg-muted",
            )}
          >
            {typeof toolCall.result === "string"
              ? toolCall.result
              : JSON.stringify(toolCall.result, null, 2)}
          </pre>
        </details>
      )}
    </div>
  );
}
