"use client";

import { useState, useRef } from "react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Upload, X, ImageIcon } from "lucide-react";
import type { SkillInputField } from "@/lib/skills/types";

type Props = {
  field: SkillInputField;
  value: unknown;
  onChange: (value: unknown) => void;
  error?: string;
};

export function FormFieldRenderer({ field, value, onChange, error }: Props) {
  const renderField = () => {
    switch (field.type) {
      case "text":
        return (
          <Input
            type="text"
            value={(value as string) ?? ""}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder}
            className={cn(error && "border-destructive")}
          />
        );

      case "textarea":
        return (
          <textarea
            value={(value as string) ?? ""}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder}
            rows={3}
            className={cn(
              "w-full resize-none rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring",
              error && "border-destructive",
            )}
          />
        );

      case "number":
        return (
          <Input
            type="number"
            value={(value as string) ?? ""}
            onChange={(e) => onChange(e.target.value)}
            placeholder={field.placeholder}
            className={cn(error && "border-destructive")}
          />
        );

      case "select":
        return (
          <select
            value={(value as string) ?? ""}
            onChange={(e) => onChange(e.target.value)}
            className={cn(
              "w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring",
              error && "border-destructive",
            )}
          >
            <option value="">Select...</option>
            {field.options?.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        );

      case "chips":
        return <ChipsField field={field} value={value} onChange={onChange} />;

      case "file":
        return <FileField field={field} value={value} onChange={onChange} />;

      case "image":
        return <ImageField field={field} value={value} onChange={onChange} />;

      default:
        return null;
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="flex items-center gap-1 text-sm font-medium">
        {field.label}
        {field.required && <span className="text-destructive">*</span>}
      </label>
      {renderField()}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function ChipsField({
  field,
  value,
  onChange,
}: {
  field: SkillInputField;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const selected = field.multiple
    ? ((value as string[]) ?? [])
    : ((value as string) ?? "");

  function toggle(opt: string) {
    if (field.multiple) {
      const arr = Array.isArray(selected) ? selected : [];
      onChange(arr.includes(opt) ? arr.filter((v) => v !== opt) : [...arr, opt]);
    } else {
      onChange(selected === opt ? "" : opt);
    }
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {field.options?.map((opt) => {
        const isSelected = field.multiple
          ? (selected as string[]).includes(opt)
          : selected === opt;
        return (
          <button
            key={opt}
            type="button"
            onClick={() => toggle(opt)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs transition-colors",
              isSelected
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border hover:bg-muted",
            )}
          >
            {opt}
          </button>
        );
      })}
    </div>
  );
}

function FileField({
  field,
  value,
  onChange,
}: {
  field: SkillInputField;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const files = (value as File[]) ?? [];

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    if (field.multiple) {
      onChange([...files, ...selected]);
    } else {
      onChange(selected.slice(0, 1));
    }
  }

  function removeFile(index: number) {
    onChange(files.filter((_, i) => i !== index));
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => inputRef.current?.click()}
      >
        <Upload className="mr-1.5 h-3.5 w-3.5" />
        Upload file{field.multiple ? "s" : ""}
      </Button>
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        multiple={field.multiple}
        onChange={handleChange}
      />
      {files.length > 0 && (
        <div className="space-y-1">
          {files.map((f, i) => (
            <div
              key={`${f.name}-${i}`}
              className="flex items-center gap-2 rounded border px-2 py-1 text-xs"
            >
              <span className="truncate">{f.name}</span>
              <button
                type="button"
                onClick={() => removeFile(i)}
                className="shrink-0 text-muted-foreground hover:text-destructive"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ImageField({
  field,
  value,
  onChange,
}: {
  field: SkillInputField;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const files = (value as File[]) ?? [];
  const [previews, setPreviews] = useState<string[]>([]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    const newFiles = field.multiple
      ? [...files, ...selected]
      : selected.slice(0, 1);
    onChange(newFiles);

    // Generate previews
    const urls = newFiles.map((f) => URL.createObjectURL(f));
    setPreviews((prev) => {
      prev.forEach((u) => URL.revokeObjectURL(u));
      return urls;
    });
  }

  function removeImage(index: number) {
    const updated = files.filter((_, i) => i !== index);
    onChange(updated);
    setPreviews((prev) => {
      URL.revokeObjectURL(prev[index]);
      return prev.filter((_, i) => i !== index);
    });
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => inputRef.current?.click()}
      >
        <ImageIcon className="mr-1.5 h-3.5 w-3.5" />
        Upload image{field.multiple ? "s" : ""}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        multiple={field.multiple}
        onChange={handleChange}
      />
      {previews.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {previews.map((url, i) => (
            <div key={url} className="group relative">
              <img
                src={url}
                alt={`Preview ${i + 1}`}
                className="h-16 w-16 rounded-md border object-cover"
              />
              <button
                type="button"
                onClick={() => removeImage(i)}
                className="absolute -right-1 -top-1 hidden rounded-full bg-destructive p-0.5 text-destructive-foreground group-hover:block"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
