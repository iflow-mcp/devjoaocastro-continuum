#!/usr/bin/env node
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import type { Database } from "sql.js";
import { join } from "path";
import { randomUUID } from "crypto";
import { loadConfig, saveConfig, HOME, type Config } from "./config.js";
import { openDb, countMemories, addMemory, getProjects, getContext, getAllMemories } from "./db.js";
import { createHttpHandler, runStdioMcp } from "./mcp.js";
import { findClaudeBin } from "./claude-bin.js";
import { generateSnapshot } from "./snapshot.js";
import { syncInit, syncPush, syncPull } from "./sync.js";
import { rankByRelevance } from "./search.js";
import { getDeveloperDNA } from "./intelligence.js";

// ── Colors ────────────────────────────────────────────────────────────────────

const bold = (s: string) => `\x1b[1m${s}\x1b[0m`;
const green = (s: string) => `\x1b[32m${s}\x1b[0m`;
const cyan = (s: string) => `\x1b[36m${s}\x1b[0m`;
const gray = (s: string) => `\x1b[90m${s}\x1b[0m`;
const yellow = (s: string) => `\x1b[33m${s}\x1b[0m`;
const red = (s: string) => `\x1b[31m${s}\x1b[0m`;
const dim = (s: string) => `\x1b[2m${s}\x1b[0m`;

// ── CLI routing ───────────────────────────────────────────────────────────────

const [, , cmd, ...rest] = process.argv;

if (cmd === "--mcp-only" || rest.includes("--mcp-only")) {
  (async () => {
    const db = await openDb();
    await runStdioMcp(db);
  })();
} else if (cmd === "--help" || cmd === "-h") {
  console.log(`
  ${bold("continuum")} — Universal AI memory daemon

  ${cyan("Commands:")}
    continuum --mcp-only              Stdio MCP (used by AI tools internally)

  ${cyan("MCP tools (7 tools, available in any AI tool):")}
    get_context                 Load project context at session start
    search_context              Search memories with TF-IDF ranking
    add_memory                  Save a decision or insight
    list_projects               List tracked projects
    cross_project_insights      Knowledge from other projects
    developer_dna               Your developer profile
    memory_timeline             Chronological knowledge evolution
`);
} else {
  console.error(`  Unknown command: ${cmd}. Run continuum --help`);
  process.exit(1);
}