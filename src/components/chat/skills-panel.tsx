"use client";

import { useEffect, useState } from "react";
import { Sparkles, ChevronLeft, ChevronRight } from "lucide-react";
import { SkillCard } from "./skill-card";
import type { SkillInputField } from "@/lib/skills/types";

type SkillInfo = {
  name: string;
  description: string;
  metadata: { emoji?: string; tags?: string[] };
  inputs?: SkillInputField[];
};

type Props = {
  onSelectSkill: (skill: SkillInfo) => void;
  activeSkillName?: string;
  recommendedSkillIds: string[];
};

export function SkillsPanel({
  onSelectSkill,
  activeSkillName,
  recommendedSkillIds,
}: Props) {
  const [skills, setSkills] = useState<SkillInfo[]>([]);
  const [collapsed, setCollapsed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/skills")
      .then((r) => r.json())
      .then((data) => {
        setSkills(data ?? []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  // Sort: recommended first, then alphabetical
  const sortedSkills = [...skills].sort((a, b) => {
    const aRec = recommendedSkillIds.includes(a.name);
    const bRec = recommendedSkillIds.includes(b.name);
    if (aRec && !bRec) return -1;
    if (!aRec && bRec) return 1;
    return a.name.localeCompare(b.name);
  });

  if (collapsed) {
    return (
      <div className="flex w-12 flex-col items-center rounded-2xl bg-background py-3 shadow-panel">
        <button
          onClick={() => setCollapsed(false)}
          className="rounded p-1 hover:bg-muted"
          title="Show Skills"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="mt-3 flex flex-col items-center gap-2">
          {sortedSkills.slice(0, 6).map((s) => (
            <button
              key={s.name}
              onClick={() => onSelectSkill(s)}
              className="text-base leading-none"
              title={s.name}
            >
              {s.metadata.emoji || "🔧"}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex w-[260px] flex-col overflow-hidden rounded-2xl bg-background shadow-panel">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border/40 px-3 py-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-sm font-semibold">Skills</span>
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
            {skills.length}
          </span>
        </div>
        <button
          onClick={() => setCollapsed(true)}
          className="rounded p-1 hover:bg-muted"
          title="Collapse"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Skills list */}
      <div className="flex-1 overflow-y-auto p-2">
        {loading ? (
          <p className="px-2 py-4 text-center text-xs text-muted-foreground">
            Loading skills...
          </p>
        ) : sortedSkills.length === 0 ? (
          <p className="px-2 py-4 text-center text-xs text-muted-foreground">
            No skills available
          </p>
        ) : (
          <div className="space-y-1.5">
            {sortedSkills.map((skill) => (
              <SkillCard
                key={skill.name}
                skill={skill}
                isActive={activeSkillName === skill.name}
                isRecommended={recommendedSkillIds.includes(skill.name)}
                onClick={() => onSelectSkill(skill)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
