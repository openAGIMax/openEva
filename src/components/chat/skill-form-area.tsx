"use client";

import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { X, Send } from "lucide-react";
import { FormFieldRenderer } from "./form-field-renderer";
import type { SkillInputField } from "@/lib/skills/types";

type SkillInfo = {
  name: string;
  description: string;
  metadata: { emoji?: string };
  inputs?: SkillInputField[];
};

type Props = {
  skill: SkillInfo;
  onSubmit: (formattedMessage: string, skillName: string) => void;
  onCancel: () => void;
};

export function SkillFormArea({ skill, onSubmit, onCancel }: Props) {
  const fields = skill.inputs ?? [];
  const [values, setValues] = useState<Record<string, unknown>>(() => {
    const init: Record<string, unknown> = {};
    for (const f of fields) {
      if (f.default !== undefined) init[f.key] = f.default;
    }
    return init;
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const updateField = useCallback((key: string, value: unknown) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  function validate(): boolean {
    const newErrors: Record<string, string> = {};
    for (const f of fields) {
      if (!f.required) continue;
      const v = values[f.key];
      if (v === undefined || v === null || v === "") {
        newErrors[f.key] = `${f.label} is required`;
      } else if (Array.isArray(v) && v.length === 0) {
        newErrors[f.key] = `${f.label} is required`;
      }
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }

  function handleSubmit() {
    if (!validate()) return;

    // Format form values into structured message
    const lines: string[] = [`[Skill: ${skill.name}]`];
    for (const f of fields) {
      const v = values[f.key];
      if (v === undefined || v === null || v === "") continue;

      if (f.type === "file" || f.type === "image") {
        const fileList = v as File[];
        if (fileList.length > 0) {
          lines.push(`${f.label}: ${fileList.map((file) => file.name).join(", ")}`);
        }
      } else if (Array.isArray(v)) {
        lines.push(`${f.label}: ${v.join(", ")}`);
      } else {
        lines.push(`${f.label}: ${v}`);
      }
    }

    onSubmit(lines.join("\n"), skill.name);
  }

  return (
    <div className="mx-auto w-full max-w-full px-2 pb-3 md:max-w-3xl md:px-4 md:pb-5">
      <div className="overflow-hidden rounded-2xl border border-border/50 bg-background/95 shadow-lg backdrop-blur-sm">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-lg">{skill.metadata.emoji || "🔧"}</span>
            <span className="text-sm font-medium">{skill.name}</span>
            <span className="text-xs text-muted-foreground">
              {skill.description}
            </span>
          </div>
          <button
            onClick={onCancel}
            className="rounded-lg p-1 hover:bg-muted"
            title="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form fields */}
        <div className="max-h-[320px] overflow-y-auto border-t border-border/30 px-4 py-3">
          <div className="space-y-4">
            {fields.map((field) => (
              <FormFieldRenderer
                key={field.key}
                field={field}
                value={values[field.key]}
                onChange={(v) => updateField(field.key, v)}
                error={errors[field.key]}
              />
            ))}
          </div>
        </div>

        {/* Submit */}
        <div className="flex justify-end border-t border-border/30 px-4 py-2.5">
          <Button onClick={handleSubmit} size="sm" className="gap-1.5 rounded-xl">
            <Send className="h-3.5 w-3.5" />
            Submit
          </Button>
        </div>
      </div>
    </div>
  );
}
