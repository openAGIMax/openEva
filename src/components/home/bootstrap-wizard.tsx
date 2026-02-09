"use client";

import { useState } from "react";

interface BootstrapWizardProps {
  onComplete: () => void;
}

type Step = "welcome" | "aiName" | "style" | "role";

const STEPS: Step[] = ["welcome", "aiName", "style", "role"];

const STYLE_OPTIONS = [
  { value: "简洁直接", label: "简洁直接", desc: "直接给答案，不说废话" },
  { value: "详细解释", label: "详细解释", desc: "耐心讲解，条理清晰" },
  { value: "看情况", label: "看情况", desc: "根据问题复杂度调整" },
];

const ROLE_OPTIONS = [
  { value: "开发者", label: "开发者" },
  { value: "设计师", label: "设计师" },
  { value: "产品经理", label: "产品经理" },
  { value: "学生", label: "学生" },
];

export function BootstrapWizard({ onComplete }: BootstrapWizardProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [userName, setUserName] = useState("");
  const [aiName, setAiName] = useState("");
  const [style, setStyle] = useState("");
  const [role, setRole] = useState("");
  const [customRole, setCustomRole] = useState("");
  const [saving, setSaving] = useState(false);

  const step = STEPS[stepIndex];
  const isLast = stepIndex === STEPS.length - 1;

  function next() {
    if (isLast) {
      handleComplete();
    } else {
      setStepIndex((i) => i + 1);
    }
  }

  async function handleComplete() {
    setSaving(true);
    try {
      await fetch("/api/bootstrap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userName: userName || "你",
          aiName: aiName || "小 Eva",
          language: "中文",
          role: role === "Other" ? customRole || "开发者" : role || "开发者",
          style: style || "看情况",
        }),
      });
      onComplete();
    } catch (err) {
      console.error("Bootstrap save failed:", err);
      setSaving(false);
    }
  }

  function canProceed() {
    switch (step) {
      case "welcome":
        return true;
      case "aiName":
        return true;
      case "style":
        return !!style;
      case "role":
        return !!role && (role !== "Other" || !!customRole);
    }
  }

  return (
    <div className="flex h-full items-center justify-center">
      <div className="w-full max-w-lg px-4">
        <div className="rounded-2xl border border-border/50 bg-background p-8 shadow-panel">
          {/* Step indicator */}
          <div className="mb-8 flex gap-2">
            {STEPS.map((_, i) => (
              <div
                key={i}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  i <= stepIndex ? "bg-primary" : "bg-muted"
                }`}
              />
            ))}
          </div>

          {/* Step content */}
          <div key={step} className="animate-fade-in-up">
            {step === "welcome" && (
              <div className="space-y-6">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Step 1 / 4
                  </p>
                  <h1 className="mt-2 text-2xl font-medium text-foreground">
                    Welcome to openEva
                  </h1>
                  <p className="mt-2 text-sm text-muted-foreground">
                    你好！我是你的 AI 助手。在开始之前，让我了解你一下。
                  </p>
                </div>
                <div>
                  <label className="mb-2 block text-xs font-medium text-muted-foreground">
                    你的名字（我该怎么称呼你？）
                  </label>
                  <input
                    type="text"
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    placeholder="随便填，或者直接下一步"
                    className="w-full rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-primary/50 focus:outline-none focus:ring-1 focus:ring-primary/30"
                  />
                </div>
              </div>
            )}

            {step === "aiName" && (
              <div className="space-y-6">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Step 2 / 4
                  </p>
                  <h1 className="mt-2 text-2xl font-medium text-foreground">
                    给我起个名字？
                  </h1>
                  <p className="mt-2 text-sm text-muted-foreground">
                    你可以给 AI 助手起个名字，或者用默认的。
                  </p>
                </div>
                <div>
                  <label className="mb-2 block text-xs font-medium text-muted-foreground">
                    AI 名称
                  </label>
                  <input
                    type="text"
                    value={aiName}
                    onChange={(e) => setAiName(e.target.value)}
                    placeholder="小 Eva"
                    className="w-full rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-primary/50 focus:outline-none focus:ring-1 focus:ring-primary/30"
                  />
                </div>
              </div>
            )}

            {step === "style" && (
              <div className="space-y-6">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Step 3 / 4
                  </p>
                  <h1 className="mt-2 text-2xl font-medium text-foreground">
                    回答风格偏好
                  </h1>
                  <p className="mt-2 text-sm text-muted-foreground">
                    选择你喜欢的回答风格。
                  </p>
                </div>
                <div className="space-y-2">
                  {STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => setStyle(opt.value)}
                      className={`w-full rounded-xl border px-4 py-3 text-left text-sm transition-all ${
                        style === opt.value
                          ? "border-primary bg-primary/5 text-foreground"
                          : "border-border/50 bg-muted/30 text-muted-foreground hover:bg-muted/50"
                      }`}
                    >
                      <div className="font-medium">{opt.label}</div>
                      <div className="mt-0.5 text-xs opacity-70">
                        {opt.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === "role" && (
              <div className="space-y-6">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Step 4 / 4
                  </p>
                  <h1 className="mt-2 text-2xl font-medium text-foreground">
                    你的角色
                  </h1>
                  <p className="mt-2 text-sm text-muted-foreground">
                    告诉我你的角色，我会调整回答方式。
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {ROLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      onClick={() => setRole(opt.value)}
                      className={`rounded-xl border px-4 py-3 text-center text-sm transition-all ${
                        role === opt.value
                          ? "border-primary bg-primary/5 text-foreground"
                          : "border-border/50 bg-muted/30 text-muted-foreground hover:bg-muted/50"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                  <button
                    onClick={() => setRole("Other")}
                    className={`col-span-2 rounded-xl border px-4 py-3 text-center text-sm transition-all ${
                      role === "Other"
                        ? "border-primary bg-primary/5 text-foreground"
                        : "border-border/50 bg-muted/30 text-muted-foreground hover:bg-muted/50"
                    }`}
                  >
                    其他
                  </button>
                </div>
                {role === "Other" && (
                  <input
                    type="text"
                    value={customRole}
                    onChange={(e) => setCustomRole(e.target.value)}
                    placeholder="你的角色..."
                    className="w-full rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-primary/50 focus:outline-none focus:ring-1 focus:ring-primary/30"
                  />
                )}
              </div>
            )}
          </div>

          {/* Navigation */}
          <div className="mt-8 flex items-center justify-between">
            {stepIndex > 0 ? (
              <button
                onClick={() => setStepIndex((i) => i - 1)}
                className="rounded-lg px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                Back
              </button>
            ) : (
              <div />
            )}
            <button
              onClick={next}
              disabled={!canProceed() || saving}
              className="inline-flex h-9 items-center rounded-full border border-border px-6 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {saving ? "Saving..." : isLast ? "Complete" : "Next"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
