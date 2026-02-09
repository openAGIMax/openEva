"use client";

import { FileBrowser } from "@/components/file-browser";

export default function FilesPage() {
  return (
    <div className="h-full overflow-auto rounded-none md:rounded-2xl bg-background shadow-panel">
      <FileBrowser root="files" title="Files" allowUpload />
    </div>
  );
}
