"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {
  Folder,
  FileText,
  FileCode,
  FileImage,
  File,
  FileArchive,
  FileSpreadsheet,
  ChevronRight,
  Home,
  ArrowLeft,
  X,
  Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type FileEntry = {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  extension: string;
};

type Props = {
  type: "local" | "cloudflare";
  onClose: () => void;
};

// ---------------------------------------------------------------------------
// File icon / extension maps (shared with file-browser.tsx)
// ---------------------------------------------------------------------------

const FILE_ICONS: Record<string, typeof File> = {
  ts: FileCode, tsx: FileCode, js: FileCode, jsx: FileCode,
  py: FileCode, rs: FileCode, go: FileCode, java: FileCode,
  c: FileCode, cpp: FileCode, h: FileCode, css: FileCode,
  html: FileCode, json: FileCode, yaml: FileCode, yml: FileCode,
  toml: FileCode, xml: FileCode, sql: FileCode, sh: FileCode,
  md: FileText, txt: FileText, log: FileText,
  csv: FileSpreadsheet, xls: FileSpreadsheet, xlsx: FileSpreadsheet,
  png: FileImage, jpg: FileImage, jpeg: FileImage, gif: FileImage,
  svg: FileImage, webp: FileImage, ico: FileImage,
  zip: FileArchive, tar: FileArchive, gz: FileArchive,
  rar: FileArchive, "7z": FileArchive,
};

const VIEWABLE_EXTENSIONS = new Set([
  "md", "txt", "log", "json", "yaml", "yml", "toml", "xml",
  "ts", "tsx", "js", "jsx", "py", "rs", "go", "java",
  "c", "cpp", "h", "css", "html", "sql", "sh", "csv",
  "env", "conf", "cfg", "ini", "properties",
]);

const PRISM_LANG_MAP: Record<string, string> = {
  ts: "typescript", tsx: "tsx", js: "javascript", jsx: "jsx",
  py: "python", rs: "rust", go: "go", java: "java",
  c: "c", cpp: "cpp", h: "c", css: "css", html: "html",
  json: "json", yaml: "yaml", yml: "yaml", toml: "toml",
  xml: "xml", sql: "sql", sh: "bash", csv: "csv",
  md: "markdown", txt: "text", log: "text",
};

function getFileIcon(entry: FileEntry) {
  if (entry.isDirectory) return Folder;
  return FILE_ICONS[entry.extension.toLowerCase()] ?? File;
}

function formatSize(bytes: number): string {
  if (bytes === 0) return "--";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function SandboxFilePanel({ type, onClose }: Props) {
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [currentPath, setCurrentPath] = useState("");
  const [loading, setLoading] = useState(true);

  // File viewer state
  const [openFile, setOpenFile] = useState<{ path: string; name: string } | null>(null);
  const [fileContent, setFileContent] = useState("");
  const [fileLoading, setFileLoading] = useState(false);

  // Upload state
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCounter = useRef(0);

  // ---------------------------------------------------------------------------
  // Data fetching
  // ---------------------------------------------------------------------------

  const fetchFiles = useCallback(async (path: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ root: "files", path: path || "." });
      const res = await fetch(`/api/workspace-files?${params}`);
      const data = await res.json();
      setFiles(data.files ?? []);
      setCurrentPath(data.path ?? "");
    } catch {
      setFiles([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFiles("");
  }, [fetchFiles]);

  // ---------------------------------------------------------------------------
  // File viewer
  // ---------------------------------------------------------------------------

  async function viewFile(entry: FileEntry) {
    if (entry.isDirectory) {
      fetchFiles(entry.path);
      return;
    }
    if (!VIEWABLE_EXTENSIONS.has(entry.extension.toLowerCase())) return;

    setOpenFile({ path: entry.path, name: entry.name });
    setFileLoading(true);
    try {
      const params = new URLSearchParams({
        root: "files",
        path: entry.path,
        action: "read",
      });
      const res = await fetch(`/api/workspace-files?${params}`);
      const data = await res.json();
      setFileContent(data.error ? `Error: ${data.error}` : (data.content ?? ""));
    } catch {
      setFileContent("Error loading file");
    } finally {
      setFileLoading(false);
    }
  }

  function closeFile() {
    setOpenFile(null);
    setFileContent("");
  }

  function navigateUp() {
    if (!currentPath) return;
    const parts = currentPath.split("/");
    parts.pop();
    fetchFiles(parts.join("/") || "");
  }

  // ---------------------------------------------------------------------------
  // Upload handlers
  // ---------------------------------------------------------------------------

  async function uploadFiles(fileList: FileList | globalThis.File[]) {
    const items = Array.from(fileList);
    if (items.length === 0) return;
    setUploading(true);
    try {
      for (const file of items) {
        const filePath = currentPath ? `${currentPath}/${file.name}` : file.name;
        const content = await file.text();
        await fetch("/api/workspace-files", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ root: "files", path: filePath, content }),
        });
      }
      fetchFiles(currentPath);
    } finally {
      setUploading(false);
    }
  }

  function handleDragEnter(e: React.DragEvent) {
    e.preventDefault(); e.stopPropagation();
    dragCounter.current++;
    if (e.dataTransfer.types.includes("Files")) setDragging(true);
  }
  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault(); e.stopPropagation();
    dragCounter.current--;
    if (dragCounter.current === 0) setDragging(false);
  }
  function handleDragOver(e: React.DragEvent) {
    e.preventDefault(); e.stopPropagation();
  }
  function handleDrop(e: React.DragEvent) {
    e.preventDefault(); e.stopPropagation();
    setDragging(false); dragCounter.current = 0;
    if (e.dataTransfer.files.length > 0) uploadFiles(e.dataTransfer.files);
  }

  // ---------------------------------------------------------------------------
  // Breadcrumbs
  // ---------------------------------------------------------------------------

  const breadcrumbs = currentPath ? currentPath.split("/") : [];

  // ---------------------------------------------------------------------------
  // Render: File content viewer
  // ---------------------------------------------------------------------------

  if (openFile) {
    const ext = openFile.name.split(".").pop()?.toLowerCase() ?? "";
    const isMarkdown = ext === "md";
    const lang = PRISM_LANG_MAP[ext] ?? "text";

    return (
      <div className="flex h-full w-full max-h-[85vh] max-w-[420px] md:h-[520px] flex-col rounded-md border bg-popover shadow-lg">
        {/* Header */}
        <div className="flex items-center justify-between border-b px-3 py-2">
          <div className="flex items-center gap-2 overflow-hidden">
            <button
              onClick={closeFile}
              className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <span className="truncate text-sm font-medium">{openFile.name}</span>
          </div>
          <button
            onClick={onClose}
            className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Content */}
        {fileLoading ? (
          <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
            Loading...
          </div>
        ) : isMarkdown ? (
          <div className="prose prose-sm dark:prose-invert max-w-none flex-1 overflow-auto p-4">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                code({ className, children, ...props }) {
                  const match = /language-(\w+)/.exec(className || "");
                  const inline = !match;
                  return inline ? (
                    <code className={cn("rounded bg-muted px-1 py-0.5 text-sm", className)} {...props}>
                      {children}
                    </code>
                  ) : (
                    <SyntaxHighlighter
                      style={oneDark}
                      language={match[1]}
                      PreTag="div"
                    >
                      {String(children).replace(/\n$/, "")}
                    </SyntaxHighlighter>
                  );
                },
              }}
            >
              {fileContent}
            </ReactMarkdown>
          </div>
        ) : (
          <div className="flex-1 overflow-auto">
            <SyntaxHighlighter
              style={oneDark}
              language={lang}
              showLineNumbers
              customStyle={{
                margin: 0,
                borderRadius: 0,
                minHeight: "100%",
                fontSize: "12px",
              }}
            >
              {fileContent}
            </SyntaxHighlighter>
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Render: File list
  // ---------------------------------------------------------------------------

  return (
    <div
      className="flex h-full w-full max-h-[85vh] max-w-[420px] md:h-[520px] flex-col rounded-md border bg-popover shadow-lg"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* Drag overlay */}
      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center rounded-md border-2 border-dashed border-primary bg-primary/5">
          <div className="flex flex-col items-center gap-2 text-primary">
            <Upload className="h-8 w-8" />
            <p className="text-sm font-medium">Drop files here to upload</p>
          </div>
        </div>
      )}

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => { if (e.target.files) { uploadFiles(e.target.files); e.target.value = ""; } }}
      />

      {/* Header */}
      <div className="flex items-center justify-between border-b px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">Sandbox Files</span>
          <span
            className={cn(
              "rounded px-1.5 py-0.5 text-[10px] font-medium",
              type === "cloudflare"
                ? "bg-blue-500/10 text-blue-500"
                : "bg-green-500/10 text-green-500",
            )}
          >
            {type === "cloudflare" ? "Cloud" : "Local"}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className={cn(
              "rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              uploading && "pointer-events-none opacity-50",
            )}
            title={uploading ? "Uploading..." : "Upload files"}
          >
            <Upload className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Breadcrumb */}
      <div className="flex items-center gap-1 border-b px-3 py-1.5 text-xs">
        <button
          onClick={() => fetchFiles("")}
          className="flex items-center gap-1 rounded px-1 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Home className="h-3 w-3" />
        </button>
        {breadcrumbs.map((part, i) => {
          const path = breadcrumbs.slice(0, i + 1).join("/");
          return (
            <span key={path} className="flex items-center gap-1">
              <ChevronRight className="h-3 w-3 text-muted-foreground" />
              <button
                onClick={() => fetchFiles(path)}
                className={cn(
                  "rounded px-1 py-0.5 hover:bg-muted",
                  i === breadcrumbs.length - 1
                    ? "font-medium text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {part}
              </button>
            </span>
          );
        })}
        {currentPath && (
          <button
            onClick={navigateUp}
            className="ml-auto rounded px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Up
          </button>
        )}
      </div>

      {/* Uploading indicator */}
      {uploading && (
        <div className="flex items-center gap-2 border-b bg-primary/5 px-3 py-1.5 text-xs text-primary">
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          Uploading...
        </div>
      )}

      {/* File list */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
            Loading...
          </div>
        ) : files.length === 0 ? (
          <div
            className="flex cursor-pointer flex-col items-center justify-center py-12 text-muted-foreground transition-colors hover:text-primary"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="mb-2 h-8 w-8 opacity-30" />
            <p className="text-sm">Empty folder</p>
            <p className="mt-1 text-[10px]">Click or drag files to upload</p>
          </div>
        ) : (
          files.map((entry) => {
            const Icon = getFileIcon(entry);
            const clickable =
              entry.isDirectory ||
              VIEWABLE_EXTENSIONS.has(entry.extension.toLowerCase());
            return (
              <div
                key={entry.path}
                className={cn(
                  "flex items-center px-3 py-1.5 text-sm transition-colors",
                  clickable
                    ? "cursor-pointer hover:bg-muted"
                    : "hover:bg-muted/50",
                )}
                onClick={() => viewFile(entry)}
              >
                <div className="flex flex-1 items-center gap-2 overflow-hidden">
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      entry.isDirectory
                        ? "text-blue-500"
                        : "text-muted-foreground",
                    )}
                  />
                  <span className="truncate">{entry.name}</span>
                </div>
                <span className="ml-2 shrink-0 text-xs text-muted-foreground">
                  {entry.isDirectory ? "--" : formatSize(entry.size)}
                </span>
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      {!loading && files.length > 0 && (
        <div className="border-t px-3 py-1.5 text-[10px] text-muted-foreground">
          {files.filter((f) => f.isDirectory).length} folders,{" "}
          {files.filter((f) => !f.isDirectory).length} files
        </div>
      )}
    </div>
  );
}
