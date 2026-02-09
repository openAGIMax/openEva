"use client";

import { cn } from "@/lib/utils";
import type { SkillInputField } from "@/lib/skills/types";

type SkillInfo = {
  name: string;
  description: string;
  metadata: { emoji?: string; tags?: string[] };
  inputs?: SkillInputField[];
};

type Props = {
  skill: SkillInfo;
  isActive: boolean;
  isRecommended: boolean;
  onClick: () => void;
};

export function SkillCard({ skill, isActive, isRecommended, onClick }: Props) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors hover:bg-muted/50",
        isActive && "border-primary bg-primary/5",
        isRecommended && !isActive && "border-blue-200 bg-blue-50/50 dark:border-blue-800 dark:bg-blue-950/30",
      )}
    >
      <span className="mt-0.5 text-lg leading-none">
        {skill.metadata.emoji || "🔧"}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium">{skill.name}</span>
          {isRecommended && (
            <span className="shrink-0 rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-900 dark:text-blue-300">
              Suggested
            </span>
          )}
        </div>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
          {skill.description}
        </p>
        {skill.inputs && skill.inputs.length > 0 && (
          <span className="mt-1 inline-block text-[10px] text-muted-foreground/70">
            {skill.inputs.length} field{skill.inputs.length > 1 ? "s" : ""} &middot; Quick form
          </span>
        )}
      </div>
    </button>
  );
}
