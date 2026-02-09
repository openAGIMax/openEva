export type SkillInputFieldType =
  | "text"
  | "textarea"
  | "number"
  | "select"
  | "chips"
  | "file"
  | "image";

export type SkillInputField = {
  key: string;
  label: string;
  type: SkillInputFieldType;
  required?: boolean;
  placeholder?: string;
  options?: string[];
  multiple?: boolean;
  default?: string | number;
};

export type SkillEntry = {
  /** Directory name, used as unique ID */
  name: string;
  description: string;
  /** Markdown body after frontmatter */
  content: string;
  /** Absolute path to SKILL.md */
  filePath: string;
  metadata: {
    always?: boolean;
    emoji?: string;
    requires?: {
      tools?: string[];
      env?: string[];
    };
    tags?: string[];
  };
  inputs?: SkillInputField[];
};
