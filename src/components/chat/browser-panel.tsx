"use client";

import { useState, useEffect, useRef } from "react";
import { X, Globe, RefreshCw, Maximize2, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type BrowserPanelProps = {
  sessionId: string;
  url: string;
  title: string;
  /** base64 JPEG */
  screenshot: string;
  onClose: () => void;
  /** Display mode: "popup" for absolute-positioned dropdown, "sidebar" for side panel */
  mode?: "popup" | "sidebar";
};

export function BrowserPanel({
  sessionId,
  url,
  title,
  screenshot,
  onClose,
  mode = "sidebar",
}: BrowserPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [currentUrl, setCurrentUrl] = useState(url);
  const [currentTitle, setCurrentTitle] = useState(title);
  const [currentScreenshot, setCurrentScreenshot] = useState(screenshot);
  const [refreshing, setRefreshing] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  // Update when props change
  useEffect(() => {
    if (url) setCurrentUrl(url);
    if (title) setCurrentTitle(title);
    if (screenshot) setCurrentScreenshot(screenshot);
  }, [url, title, screenshot]);

  async function refreshScreenshot() {
    setRefreshing(true);
    try {
      const res = await fetch(
        `/api/browser/${encodeURIComponent(sessionId)}/screenshot`,
      );
      if (res.ok) {
        const blob = await res.blob();
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = reader.result as string;
          // Extract base64 from data URL
          const b64 = dataUrl.split(",")[1];
          if (b64) setCurrentScreenshot(b64);
        };
        reader.readAsDataURL(blob);
      }
    } catch {
      // ignore
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div
      className={cn(
        "flex flex-col bg-background transition-all",
        mode === "popup"
          ? "h-full w-full max-h-[90vh] max-w-[90vw] rounded-lg border shadow-lg md:h-[520px] md:w-[420px] md:max-h-none md:max-w-none"
          : cn("border-l", expanded ? "w-[800px]" : "w-[480px]"),
      )}
    >
      {/* Title bar */}
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <Globe className="h-3.5 w-3.5 text-muted-foreground" />
        <div className="flex-1 overflow-hidden">
          <p className="truncate text-xs font-medium">{currentTitle || "Browser"}</p>
          <p className="truncate text-[10px] text-muted-foreground">
            {currentUrl}
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          className="h-6 w-6 p-0"
          onClick={refreshScreenshot}
          disabled={refreshing}
        >
          <RefreshCw
            className={cn("h-3 w-3", refreshing && "animate-spin")}
          />
        </Button>
        {mode === "sidebar" && (
          <Button
            size="sm"
            variant="ghost"
            className="h-6 w-6 p-0"
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? (
              <Minimize2 className="h-3 w-3" />
            ) : (
              <Maximize2 className="h-3 w-3" />
            )}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          className="h-6 w-6 p-0"
          onClick={onClose}
        >
          <X className="h-3 w-3" />
        </Button>
      </div>

      {/* Screenshot */}
      <div className="flex-1 overflow-auto bg-black/5 p-1">
        {currentScreenshot ? (
          <img
            ref={imgRef}
            src={`data:image/jpeg;base64,${currentScreenshot}`}
            alt="Browser screenshot"
            className="w-full rounded-sm"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            No screenshot available
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t px-3 py-1.5 text-[10px] text-muted-foreground">
        <span>Session: {sessionId}</span>
        <span>Live view</span>
      </div>
    </div>
  );
}
