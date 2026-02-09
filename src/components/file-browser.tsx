"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {
  List,
  LayoutGrid,
  Folder,
  FileText,
  FileCode,
  FileImage,
  File,
  FileArchive,
  FileSpreadsheet,
  ChevronRight,
  Home,
  ArrowUp,
  ArrowDown,
  Upload,
  X,
  Save,
  Eye,
  Pencil,
  ArrowLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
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

type SortKey = "name" | "size";
type SortDir = "asc" | "desc";

type Props = {
  /** Workspace subdirectory root: "files", "memory", "skills", "knowledge" */
  root: string;
  /** Page title */
  title: string;
  /** Show upload button */
  allowUpload?: boolean;
};

// ---------------------------------------------------------------------------
// File icon mapping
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

const EDITABLE_EXTENSIONS = new Set([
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

export function FileBrowser({ root, title, allowUpload = false }: Props) {
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [currentPath, setCurrentPath] = useState("");
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  // File viewer/editor state
  const [openFile, setOpenFile] = useState<{ path: string; name: string } | null>(null);
  const [fileContent, setFileContent] = useState("");
  const [editContent, setEditContent] = useState("");
  const [fileLoading, setFileLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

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
      const params = new URLSearchParams({ root, path: path || "." });
      const res = await fetch(`/api/workspace-files?${params}`);
      const data = await res.json();
      setFiles(data.files ?? []);
      setCurrentPath(data.path ?? "");
    } catch {
      setFiles([]);
    } finally {
      setLoading(false);
    }
  }, [root]);

  useEffect(() => {
    fetchFiles("");
  }, [fetchFiles]);

  // ---------------------------------------------------------------------------
  // File viewer
  // ---------------------------------------------------------------------------

  async function openFileContent(entry: FileEntry) {
    if (entry.isDirectory) {
      fetchFiles(entry.path);
      return;
    }

    if (!EDITABLE_EXTENSIONS.has(entry.extension.toLowerCase())) return;

    setOpenFile({ path: entry.path, name: entry.name });
    setFileLoading(true);
    setEditing(false);
    setDirty(false);

    try {
      const params = new URLSearchParams({ root, path: entry.path, action: "read" });
      const res = await fetch(`/api/workspace-files?${params}`);
      const data = await res.json();
      if (data.error) {
        setFileContent(`Error: ${data.error}`);
      } else {
        setFileContent(data.content ?? "");
        setEditContent(data.content ?? "");
      }
    } catch {
      setFileContent("Error loading file");
    } finally {
      setFileLoading(false);
    }
  }

  async function saveFile() {
    if (!openFile) return;
    setSaving(true);
    try {
      await fetch("/api/workspace-files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ root, path: openFile.path, content: editContent }),
      });
      setFileContent(editContent);
      setDirty(false);
      setEditing(false);
    } catch {
      // Save failed
    } finally {
      setSaving(false);
    }
  }

  function closeFile() {
    if (dirty && !confirm("You have unsaved changes. Discard?")) return;
    setOpenFile(null);
    setEditing(false);
    setDirty(false);
  }

  // ---------------------------------------------------------------------------
  // Upload handlers
  // ---------------------------------------------------------------------------

  async function uploadFiles(fileList: FileList | File[]) {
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
          body: JSON.stringify({ root, path: filePath, content }),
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
  // Navigation
  // ---------------------------------------------------------------------------

  function navigateUp() {
    if (!currentPath) return;
    const parts = currentPath.split("/");
    parts.pop();
    fetchFiles(parts.join("/") || "");
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  const sorted = [...files].sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    let cmp = 0;
    if (sortKey === "name") cmp = a.name.localeCompare(b.name);
    else cmp = a.size - b.size;
    return sortDir === "asc" ? cmp : -cmp;
  });

  const breadcrumbs = currentPath ? currentPath.split("/") : [];
  const SortIcon = sortDir === "asc" ? ArrowUp : ArrowDown;

  // ---------------------------------------------------------------------------
  // File viewer panel
  // ---------------------------------------------------------------------------

  if (openFile) {
    const ext = openFile.name.split(".").pop()?.toLowerCase() ?? "";
    const isMarkdown = ext === "md";
    const lang = PRISM_LANG_MAP[ext] ?? "text";

    return (
      <div className="flex h-full flex-col p-6">
        {/* Header */}
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={closeFile}>
              <ArrowLeft className="mr-1 h-3.5 w-3.5" />
              Back
            </Button>
            <span className="text-sm text-muted-foreground">/</span>
            <span className="text-sm font-medium">{openFile.name}</span>
          </div>
          <div className="flex items-center gap-2">
            {editing ? (
              <>
                <Button size="sm" variant="outline" onClick={() => { setEditing(false); setEditContent(fileContent); setDirty(false); }}>
                  <Eye className="mr-1 h-3.5 w-3.5" />
                  Preview
                </Button>
                <Button size="sm" disabled={saving || !dirty} onClick={saveFile}>
                  <Save className="mr-1 h-3.5 w-3.5" />
                  {saving ? "Saving..." : "Save"}
                </Button>
              </>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                <Pencil className="mr-1 h-3.5 w-3.5" />
                Edit
              </Button>
            )}
          </div>
        </div>

        {/* Content */}
        {fileLoading ? (
          <div className="flex flex-1 items-center justify-center text-muted-foreground">
            Loading...
          </div>
        ) : editing ? (
          <textarea
            className="flex-1 resize-none rounded-md border bg-[#282c34] p-4 font-mono text-sm text-gray-200 outline-none focus:ring-2 focus:ring-primary"
            value={editContent}
            onChange={(e) => { setEditContent(e.target.value); setDirty(true); }}
            spellCheck={false}
          />
        ) : isMarkdown ? (
          <div className="flex-1 overflow-auto rounded-md border p-6 prose prose-sm dark:prose-invert max-w-none">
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
          <div className="flex-1 overflow-auto rounded-md border">
            <SyntaxHighlighter
              style={oneDark}
              language={lang}
              showLineNumbers
              customStyle={{ margin: 0, borderRadius: "0.375rem", minHeight: "100%" }}
            >
              {fileContent}
            </SyntaxHighlighter>
          </div>
        )}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // File list view
  // ---------------------------------------------------------------------------

  return (
    <div
      className="relative p-6"
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* Drag overlay */}
      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center rounded-lg border-2 border-dashed border-primary bg-primary/5">
          <div className="flex flex-col items-center gap-2 text-primary">
            <Upload className="h-10 w-10" />
            <p className="text-sm font-medium">Drop files here to upload</p>
          </div>
        </div>
      )}

      {/* Hidden file input */}
      {allowUpload && (
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => { if (e.target.files) { uploadFiles(e.target.files); e.target.value = ""; } }}
        />
      )}

      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold">{title}</h1>
        <div className="flex items-center gap-2">
          {allowUpload && (
            <Button
              size="sm"
              variant="outline"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="mr-1.5 h-3.5 w-3.5" />
              {uploading ? "Uploading..." : "Upload"}
            </Button>
          )}
          <div className="flex items-center gap-1 rounded-md border p-0.5">
            <button
              onClick={() => setViewMode("list")}
              className={cn(
                "rounded p-1.5 transition-colors",
                viewMode === "list" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <List className="h-4 w-4" />
            </button>
            <button
              onClick={() => setViewMode("grid")}
              className={cn(
                "rounded p-1.5 transition-colors",
                viewMode === "grid" ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Breadcrumb */}
      <div className="mb-4 flex items-center gap-1 text-sm">
        <button
          onClick={() => fetchFiles("")}
          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Home className="h-3.5 w-3.5" />
        </button>
        {breadcrumbs.map((part, i) => {
          const path = breadcrumbs.slice(0, i + 1).join("/");
          return (
            <span key={path} className="flex items-center gap-1">
              <ChevronRight className="h-3 w-3 text-muted-foreground" />
              <button
                onClick={() => fetchFiles(path)}
                className={cn(
                  "rounded px-1.5 py-0.5 hover:bg-muted",
                  i === breadcrumbs.length - 1 ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {part}
              </button>
            </span>
          );
        })}
        {currentPath && (
          <Button size="sm" variant="ghost" className="ml-2 h-6 px-2 text-xs" onClick={navigateUp}>
            Up
          </Button>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground">Loading...</div>
      ) : sorted.length === 0 ? (
        <div
          className={cn(
            "flex flex-col items-center justify-center rounded-lg border-2 border-dashed py-16 text-muted-foreground transition-colors",
            allowUpload && "cursor-pointer hover:border-primary hover:text-primary",
          )}
          onClick={allowUpload ? () => fileInputRef.current?.click() : undefined}
        >
          <Upload className="mb-3 h-12 w-12 opacity-30" />
          <p>This folder is empty</p>
          {allowUpload && <p className="mt-1 text-xs">Click or drag files here to upload</p>}
        </div>
      ) : viewMode === "list" ? (
        <div className="rounded-md border">
          <div className="flex items-center border-b bg-muted/50 px-3 py-2 text-xs font-medium text-muted-foreground">
            <button className="flex flex-1 items-center gap-1" onClick={() => toggleSort("name")}>
              Name {sortKey === "name" && <SortIcon className="h-3 w-3" />}
            </button>
            <button className="flex w-24 items-center justify-end gap-1" onClick={() => toggleSort("size")}>
              Size {sortKey === "size" && <SortIcon className="h-3 w-3" />}
            </button>
          </div>
          {sorted.map((entry) => {
            const Icon = getFileIcon(entry);
            const clickable = entry.isDirectory || EDITABLE_EXTENSIONS.has(entry.extension.toLowerCase());
            return (
              <div
                key={entry.path}
                className={cn(
                  "flex items-center px-3 py-2 text-sm transition-colors",
                  clickable ? "cursor-pointer hover:bg-muted" : "hover:bg-muted/50",
                )}
                onClick={() => openFileContent(entry)}
              >
                <div className="flex flex-1 items-center gap-2 overflow-hidden">
                  <Icon className={cn("h-4 w-4 shrink-0", entry.isDirectory ? "text-blue-500" : "text-muted-foreground")} />
                  <span className="truncate">{entry.name}</span>
                </div>
                <span className="w-24 text-right text-xs text-muted-foreground">
                  {entry.isDirectory ? "--" : formatSize(entry.size)}
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {sorted.map((entry) => {
            const Icon = getFileIcon(entry);
            const clickable = entry.isDirectory || EDITABLE_EXTENSIONS.has(entry.extension.toLowerCase());
            return (
              <div
                key={entry.path}
                className={cn(
                  "flex flex-col items-center gap-1.5 rounded-lg border p-3 text-center transition-colors",
                  clickable ? "cursor-pointer hover:border-primary hover:bg-muted" : "hover:bg-muted/50",
                )}
                onClick={() => openFileContent(entry)}
              >
                <Icon className={cn("h-8 w-8", entry.isDirectory ? "text-blue-500" : "text-muted-foreground")} />
                <span className="w-full truncate text-xs font-medium">{entry.name}</span>
                <span className="text-[10px] text-muted-foreground">
                  {entry.isDirectory ? "Folder" : formatSize(entry.size)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {!loading && sorted.length > 0 && (
        <div className="mt-3 text-xs text-muted-foreground">
          {sorted.filter((f) => f.isDirectory).length} folders,{" "}
          {sorted.filter((f) => !f.isDirectory).length} files
        </div>
      )}
    </div>
  );
}
