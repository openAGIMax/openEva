import type { SkillEntry } from "./types";

/**
 * Format skills for system prompt injection.
 * Follows OpenClaw's pattern:
 * - XML-style <available_skills> listing for the model to scan
 * - Skills with always=true have content injected directly
 * - Optional skills listed in compact form for on-demand activation
 */
export function formatSkillsForSystemPrompt(entries: SkillEntry[]): string {
  if (!entries.length) return "";

  const always = entries.filter((e) => e.metadata.always);
  const optional = entries.filter((e) => !e.metadata.always);

  const sections: string[] = [];

  // Always-on skills: inject full content directly
  for (const s of always) {
    sections.push(`## Skill: ${s.name}\n\n${s.content}`);
  }

  // Optional skills: XML listing + content (since web agents can't read files)
  if (optional.length) {
    sections.push("## Skills (mandatory)");
    sections.push(
      "The following skills are enabled. Scan <available_skills> entries.",
    );
    sections.push(
      "- If exactly one skill clearly applies to the user's request: follow its instructions.",
    );
    sections.push(
      "- If multiple could apply: choose the most specific one.",
    );
    sections.push(
      "- If none clearly apply: do not use any skill.",
    );

    // XML listing
    const xmlEntries = optional
      .map(
        (s) =>
          `  <skill>\n    <name>${escapeXml(s.name)}</name>\n    <description>${escapeXml(s.description)}</description>\n  </skill>`,
      )
      .join("\n");
    sections.push(`\n<available_skills>\n${xmlEntries}\n</available_skills>`);

    // Inject skill content (web agent can't read files, so inline it)
    for (const s of optional) {
      sections.push(`\n### Skill: ${s.name}\n\n${s.content}`);
    }
  }

  return sections.join("\n");
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
