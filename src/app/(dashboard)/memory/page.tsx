"use client";

import { FileBrowser } from "@/components/file-browser";

export default function MemoryPage() {
  return (
    <div className="flex h-full flex-col overflow-auto">
      <div className="rounded-none md:rounded-2xl bg-background shadow-panel">
        <FileBrowser root="memory" title="Memory Files" allowUpload />
      </div>
    </div>
  );
}
