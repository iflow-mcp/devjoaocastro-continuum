#!/usr/bin/env node
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const db_js_1 = require("./db.js");
const mcp_js_1 = require("./mcp.js");
// ── Colors ────────────────────────────────────────────────────────────────────
const bold = (s) => `\x1b[1m${s}\x1b[0m`;
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const cyan = (s) => `\x1b[36m${s}\x1b[0m`;
const gray = (s) => `\x1b[90m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const dim = (s) => `\x1b[2m${s}\x1b[0m`;
// ── CLI routing ───────────────────────────────────────────────────────────────
const [, , cmd, ...rest] = process.argv;
if (cmd === "--mcp-only" || rest.includes("--mcp-only")) {
    (async () => {
        const db = await (0, db_js_1.openDb)();
        await (0, mcp_js_1.runStdioMcp)(db);
    })();
}
else if (cmd === "--help" || cmd === "-h") {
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
}
else {
    console.error(`  Unknown command: ${cmd}. Run continuum --help`);
    process.exit(1);
}
