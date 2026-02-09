import type { AgentTool } from "../types";
import { webSearchTool } from "./web-search";
import { webFetchTool } from "./web-fetch";
import { calculatorTool } from "./calculator";
import { readFileTool } from "./read-file";
import { grepTool } from "./grep";
import { listFilesTool } from "./list-files";
import { writeFileTool } from "./write-file";
import { runCommandTool } from "./run-command";
import { manageCronTool } from "./manage-cron";
import { imageAnalyzeTool } from "./image-analyze";
import { sessionsSpawnTool } from "./sessions-spawn";
import { agentsListTool } from "./agents-list";
import { browserTool } from "./browser";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const builtinTools: AgentTool<any>[] = [
  webSearchTool,
  webFetchTool,
  calculatorTool,
  readFileTool,
  grepTool,
  listFilesTool,
  writeFileTool,
  runCommandTool,
  manageCronTool,
  imageAnalyzeTool,
  sessionsSpawnTool,
  agentsListTool,
  browserTool,
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getAllBuiltinTools(): AgentTool<any>[] {
  return builtinTools;
}
