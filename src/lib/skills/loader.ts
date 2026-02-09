import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import type { SkillEntry, SkillInputField } from "./types";
import type { SandboxProviderWithWorkspace } from "@/lib/sandbox";

const BUILTIN_SKILLS_DIR = path.join(process.cwd(), "skills");

const VALID_INPUT_TYPES = new Set([
  "text", "textarea", "number", "select", "chips", "file", "image",
]);

/** Parse and validate inputs from frontmatter data */
function parseInputs(data: Record<string, unknown>): SkillInputField[] | undefined {
  const raw = data.inputs;
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const fields: SkillInputField[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || !item.key || !item.label || !item.type) continue;
    if (!VALID_INPUT_TYPES.has(item.type)) continue;
    fields.push({
      key: item.key,
      label: item.label,
      type: item.type,
      required: item.required ?? false,
      placeholder: item.placeholder,
      options: Array.isArray(item.options) ? item.options : undefined,
      multiple: item.multiple,
      default: item.default,
    });
  }
  return fields.length > 0 ? fields : undefined;
}

/**
 * Scan a directory for SKILL.md files and load them.
 */
function loadSkillsFromDir(dir: string): SkillEntry[] {
  if (!fs.existsSync(dir)) return [];

  const entries: SkillEntry[] = [];
  const dirs = fs.readdirSync(dir, { withFileTypes: true });

  for (const d of dirs) {
    if (!d.isDirectory()) continue;

    const skillFile = path.join(dir, d.name, "SKILL.md");
    if (!fs.existsSync(skillFile)) continue;

    try {
      const raw = fs.readFileSync(skillFile, "utf-8");
      const { data, content } = matter(raw);

      entries.push({
        name: data.name ?? d.name,
        description: data.description ?? "",
        content: content.trim(),
        filePath: skillFile,
        metadata: {
          always: data.metadata?.always ?? false,
          emoji: data.metadata?.emoji,
          requires: data.metadata?.requires,
          tags: data.metadata?.tags,
        },
        inputs: parseInputs(data),
      });
    } catch {
      // Skip malformed skill files
    }
  }

  return entries;
}

/**
 * Load skills from a sandbox provider's workspace.
 */
async function loadSkillsFromSandbox(
  sandbox: SandboxProviderWithWorkspace,
): Promise<SkillEntry[]> {
  const entries: SkillEntry[] = [];

  try {
    const skillDirs = await sandbox.readWorkspaceDir("skills");
    for (const dir of skillDirs) {
      if (!dir.isDirectory) continue;

      const skillName = dir.path.split("/").pop() ?? dir.path;
      const skillFilePath = `skills/${skillName}/SKILL.md`;

      try {
        const exists = await sandbox.workspaceExists(skillFilePath);
        if (!exists) continue;

        const raw = await sandbox.readWorkspaceFile(skillFilePath);
        const { data, content } = matter(raw);

        entries.push({
          name: data.name ?? skillName,
          description: data.description ?? "",
          content: content.trim(),
          filePath: skillFilePath,
          metadata: {
            always: data.metadata?.always ?? false,
            emoji: data.metadata?.emoji,
            requires: data.metadata?.requires,
            tags: data.metadata?.tags,
          },
          inputs: parseInputs(data),
        });
      } catch {
        // Skip malformed skill files
      }
    }
  } catch {
    // No skills directory
  }

  return entries;
}

/**
 * Scan the builtin skills/ directory and optionally a user workspace skills/ directory.
 * User workspace skills override builtins by name.
 *
 * Accepts either a filesystem path (legacy) or a sandbox provider.
 */
export function loadAllSkills(userWorkspacePath?: string): SkillEntry[] {
  const builtinSkills = loadSkillsFromDir(BUILTIN_SKILLS_DIR);

  if (!userWorkspacePath) return builtinSkills;

  const userSkillsDir = path.join(userWorkspacePath, "skills");
  const userSkills = loadSkillsFromDir(userSkillsDir);

  if (userSkills.length === 0) return builtinSkills;

  const userNames = new Set(userSkills.map((s) => s.name));
  const merged = builtinSkills.filter((s) => !userNames.has(s.name));
  return [...merged, ...userSkills];
}

/**
 * Async version of loadAllSkills that supports sandbox providers.
 */
export async function loadAllSkillsAsync(
  sandbox?: SandboxProviderWithWorkspace,
  userWorkspacePath?: string,
): Promise<SkillEntry[]> {
  const builtinSkills = loadSkillsFromDir(BUILTIN_SKILLS_DIR);

  let userSkills: SkillEntry[] = [];

  if (sandbox) {
    userSkills = await loadSkillsFromSandbox(sandbox);
  } else if (userWorkspacePath) {
    const userSkillsDir = path.join(userWorkspacePath, "skills");
    userSkills = loadSkillsFromDir(userSkillsDir);
  }

  if (userSkills.length === 0) return builtinSkills;

  const userNames = new Set(userSkills.map((s) => s.name));
  const merged = builtinSkills.filter((s) => !userNames.has(s.name));
  return [...merged, ...userSkills];
}

/**
 * Load skills enabled for an agent.
 */
export function loadAgentSkills(
  enabledSkillNames: string[],
  userWorkspacePath?: string,
): SkillEntry[] {
  const all = loadAllSkills(userWorkspacePath);
  const enabled = new Set(enabledSkillNames);

  return all.filter(
    (s) => s.metadata.always || enabled.has(s.name),
  );
}

/**
 * Async version of loadAgentSkills that supports sandbox providers.
 */
export async function loadAgentSkillsAsync(
  enabledSkillNames: string[],
  sandbox?: SandboxProviderWithWorkspace,
  userWorkspacePath?: string,
): Promise<SkillEntry[]> {
  const all = await loadAllSkillsAsync(sandbox, userWorkspacePath);
  const enabled = new Set(enabledSkillNames);

  return all.filter(
    (s) => s.metadata.always || enabled.has(s.name),
  );
}
