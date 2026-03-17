#!/usr/bin/env node
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const fs_1 = require("fs");
const path_1 = require("path");
const crypto_1 = require("crypto");
const config_js_1 = require("./config.js");
const db_js_1 = require("./db.js");
const daemon_js_1 = require("./daemon.js");
const mcp_js_1 = require("./mcp.js");
const claude_bin_js_1 = require("./claude-bin.js");
const snapshot_js_1 = require("./snapshot.js");
const sync_js_1 = require("./sync.js");
const search_js_1 = require("./search.js");
const intelligence_js_1 = require("./intelligence.js");
// ── Colors ────────────────────────────────────────────────────────────────────
const bold = (s) => `\x1b[1m${s}\x1b[0m`;
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const cyan = (s) => `\x1b[36m${s}\x1b[0m`;
const gray = (s) => `\x1b[90m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const dim = (s) => `\x1b[2m${s}\x1b[0m`;
// ── Banner ────────────────────────────────────────────────────────────────────
function printBanner(port) {
    console.log(`
  ${bold("◉ Continuum")} ${gray("v0.1.0")}
  ${dim("Universal AI memory — your context, everywhere.")}

  ${cyan("MCP endpoint")}  http://localhost:${port}/mcp
  ${cyan("Health")}        http://localhost:${port}/health

  ${dim("Works with: Claude Code · Cursor · Cline · Windsurf · Continue.dev")}
`);
}
// ── Auto-detect git projects in common directories ────────────────────────────
function detectProjects() {
    const searchPaths = [
        (0, path_1.join)(config_js_1.HOME, "Desktop", "Projetos"),
        (0, path_1.join)(config_js_1.HOME, "Desktop", "Projects"),
        (0, path_1.join)(config_js_1.HOME, "Projects"),
        (0, path_1.join)(config_js_1.HOME, "projects"),
        (0, path_1.join)(config_js_1.HOME, "dev"),
        (0, path_1.join)(config_js_1.HOME, "workspace"),
        process.cwd(),
    ];
    const found = [];
    const seen = new Set();
    for (const searchPath of searchPaths) {
        if (!(0, fs_1.existsSync)(searchPath))
            continue;
        try {
            const entries = (0, fs_1.readdirSync)(searchPath, { withFileTypes: true });
            for (const e of entries) {
                if (!e.isDirectory())
                    continue;
                const fullPath = (0, path_1.join)(searchPath, e.name);
                if (seen.has(fullPath))
                    continue;
                if ((0, fs_1.existsSync)((0, path_1.join)(fullPath, ".git"))) {
                    seen.add(fullPath);
                    found.push({ path: fullPath, name: e.name });
                }
            }
        }
        catch { }
    }
    return found;
}
// ── MCP config writers ────────────────────────────────────────────────────────
function configureClaudeCode() {
    const configPath = (0, path_1.join)(config_js_1.HOME, ".claude.json");
    let config = {};
    if ((0, fs_1.existsSync)(configPath)) {
        try {
            config = JSON.parse((0, fs_1.readFileSync)(configPath, "utf8"));
        }
        catch { }
    }
    const servers = config["mcpServers"] ?? {};
    servers["continuum"] = { command: "bunx", args: ["continuum", "--mcp-only"] };
    config["mcpServers"] = servers;
    (0, fs_1.writeFileSync)(configPath, JSON.stringify(config, null, 2));
    return true;
}
function configureCursor() {
    const cursorDir = (0, path_1.join)(config_js_1.HOME, ".cursor");
    if (!(0, fs_1.existsSync)(cursorDir))
        return false;
    const configPath = (0, path_1.join)(cursorDir, "mcp.json");
    let config = { mcpServers: {} };
    if ((0, fs_1.existsSync)(configPath)) {
        try {
            config = JSON.parse((0, fs_1.readFileSync)(configPath, "utf8"));
        }
        catch { }
    }
    const servers = config["mcpServers"] ?? {};
    servers["continuum"] = { command: "bunx", args: ["continuum", "--mcp-only"] };
    config["mcpServers"] = servers;
    (0, fs_1.mkdirSync)(cursorDir, { recursive: true });
    (0, fs_1.writeFileSync)(configPath, JSON.stringify(config, null, 2));
    return true;
}
// ── Commands ──────────────────────────────────────────────────────────────────
async function cmdInit() {
    console.log(`\n  ${bold("◉ Continuum")} ${gray("— setup\n")}`);
    const config = (0, config_js_1.loadConfig)();
    const claudeBin = config.claudeBin ?? (0, claude_bin_js_1.findClaudeBin)();
    if (!claudeBin) {
        console.error(`  ${red("✗")} Claude CLI not found.\n  Install from: https://claude.ai/download\n`);
        process.exit(1);
    }
    console.log(`  ${green("✓")} Claude CLI: ${gray(claudeBin)}\n`);
    // Detect projects
    const found = detectProjects();
    if (found.length > 0) {
        console.log(`  Found ${found.length} git project(s):\n`);
        for (const p of found) {
            console.log(`    ${cyan("+")} ${gray(p.path)}`);
            if (!config.projects.find((pr) => pr.path === p.path)) {
                config.projects.push(p);
            }
        }
    }
    else {
        console.log(`  ${yellow("!")} No git projects found in common directories.`);
        console.log(`  Add projects manually to ${gray("~/.continuum/config.json")}\n`);
    }
    config.claudeBin = claudeBin;
    (0, config_js_1.saveConfig)(config);
    console.log(`\n  ${green("✓")} Config saved → ${gray("~/.continuum/config.json")}`);
    // Configure MCP for AI tools
    console.log();
    if (configureClaudeCode())
        console.log(`  ${green("✓")} Claude Code MCP configured`);
    if (configureCursor())
        console.log(`  ${green("✓")} Cursor MCP configured`);
    console.log(`
  ${bold("Done!")} Start the daemon:

    ${cyan("continuum start")}

  ${dim("Every commit you make will be automatically extracted and")}
  ${dim("injected into all your AI tools via MCP.")}
`);
}
async function cmdStart(mcpOnly = false) {
    const config = (0, config_js_1.loadConfig)();
    const db = (0, db_js_1.openDb)();
    if (mcpOnly) {
        // Stdio transport — spawned by AI tools (Claude Code, Cursor, etc.)
        await (0, mcp_js_1.runStdioMcp)(db);
        return;
    }
    const claudeBin = config.claudeBin ?? (0, claude_bin_js_1.findClaudeBin)();
    if (!claudeBin) {
        console.error(`  ${red("✗")} Claude CLI not found. Run continuum init first.`);
        process.exit(1);
    }
    printBanner(config.port);
    if (config.projects.length === 0) {
        console.log(`  ${yellow("!")} No projects configured. Run ${cyan("continuum init")} first.\n`);
    }
    // Start git watcher daemon (async, runs in background)
    (0, daemon_js_1.startDaemon)(config, db, claudeBin).catch(console.error);
    // HTTP MCP server
    const handler = (0, mcp_js_1.createHttpHandler)(db);
    Bun.serve({
        port: config.port,
        fetch(req) {
            const { pathname } = new URL(req.url);
            if (pathname === "/mcp")
                return handler(req);
            if (pathname === "/health") {
                return Response.json({
                    ok: true,
                    projects: config.projects.length,
                    memories: (0, db_js_1.countMemories)(db),
                    version: "0.1.0",
                });
            }
            if (pathname === "/") {
                return new Response(buildDashboard(config, db), {
                    headers: { "Content-Type": "text/html" },
                });
            }
            return Response.json({ error: "not found" }, { status: 404 });
        },
    });
    console.log(`  Daemon running. Commit something to see it work.\n`);
}
function cmdStatus() {
    const config = (0, config_js_1.loadConfig)();
    const db = (0, db_js_1.openDb)();
    const projects = config.projects;
    const total = (0, db_js_1.countMemories)(db);
    console.log(`\n  ${bold("◉ Continuum")} ${gray("status")}\n`);
    console.log(`  ${dim("Projects:")} ${projects.length}`);
    console.log(`  ${dim("Memories:")} ${total}`);
    console.log(`  ${dim("Model:")}    ${config.model}`);
    console.log(`  ${dim("Port:")}     ${config.port}\n`);
    for (const p of projects) {
        const n = (0, db_js_1.countMemories)(db, p.name);
        console.log(`  ${cyan("◉")} ${p.name} ${gray(`(${n} memories)`)} ${dim(p.path)}`);
    }
    console.log();
}
function cmdAdd(content, project) {
    const db = (0, db_js_1.openDb)();
    (0, db_js_1.addMemory)(db, { id: (0, crypto_1.randomUUID)(), project, content, source: "manual" });
    console.log(`  ${green("✓")} Saved to ${project}`);
}
async function cmdSnapshot(projectName) {
    const config = (0, config_js_1.loadConfig)();
    const db = (0, db_js_1.openDb)();
    const claudeBin = config.claudeBin ?? (0, claude_bin_js_1.findClaudeBin)();
    if (!claudeBin) {
        console.error(`  ${red("✗")} Claude CLI not found. Run continuum init first.`);
        process.exit(1);
    }
    const targets = projectName
        ? config.projects.filter((p) => p.name === projectName)
        : config.projects;
    if (targets.length === 0) {
        console.error(`  ${red("✗")} Project not found: ${projectName}`);
        process.exit(1);
    }
    for (const project of targets) {
        console.log(`\n  ${cyan("◉")} Synthesizing context for ${bold(project.name)}...`);
        console.log(`  ${dim("Using Claude to synthesize memories into a living document")}\n`);
        const result = await (0, snapshot_js_1.generateSnapshot)(project.name, project.path, db, claudeBin, config.model);
        if (!result) {
            console.log(`  ${yellow("!")} No memories yet for ${project.name}. Make some commits first.`);
            continue;
        }
        console.log(`  ${green("✓")} CONTINUUM.md written → ${gray(result.path)}`);
        console.log(`\n${dim("─".repeat(60))}\n`);
        console.log(result.markdown.split("\n").map((l) => `  ${l}`).join("\n"));
        console.log(`\n${dim("─".repeat(60))}`);
        console.log(`\n  ${dim("Claude Code auto-loads this file. Your AI now knows everything.")}\n`);
    }
}
function installClaudeCodeHook() {
    // Write a hook that auto-injects context at session start
    const settingsPath = (0, path_1.join)(config_js_1.HOME, ".claude", "settings.json");
    let settings = {};
    if ((0, fs_1.existsSync)(settingsPath)) {
        try {
            settings = JSON.parse((0, fs_1.readFileSync)(settingsPath, "utf8"));
        }
        catch { }
    }
    const hooks = settings["hooks"] ?? {};
    // SessionStart hook: injects CONTINUUM.md into context by printing it
    // Claude Code reads hook stdout as additional context
    hooks["SessionStart"] = [
        {
            "hooks": [
                {
                    "type": "command",
                    "command": "continuum inject"
                }
            ]
        }
    ];
    settings["hooks"] = hooks;
    (0, fs_1.mkdirSync)((0, path_1.join)(config_js_1.HOME, ".claude"), { recursive: true });
    (0, fs_1.writeFileSync)(settingsPath, JSON.stringify(settings, null, 2));
}
// ── Minimal dashboard HTML ────────────────────────────────────────────────────
function buildDashboard(config, db) {
    const projects = (0, db_js_1.getProjects)(db);
    const rows = projects
        .map((p) => {
        const mems = (0, db_js_1.getContext)(db, p, 5);
        return `<details open><summary>${p} (${(0, db_js_1.countMemories)(db, p)} memories)</summary><ul>${mems.map((m) => `<li>${m.replace(/</g, "&lt;")}</li>`).join("")}</ul></details>`;
    })
        .join("\n");
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Continuum</title>
  <style>
    body { font-family: system-ui, monospace; background: #0f0f0f; color: #e5e5e5; max-width: 800px; margin: 40px auto; padding: 0 20px; }
    h1 { color: #fff; } summary { cursor: pointer; color: #0ff; padding: 8px 0; }
    li { font-size: 13px; color: #aaa; margin: 4px 0; }
    details { border: 1px solid #222; border-radius: 8px; padding: 12px; margin: 12px 0; }
    .meta { color: #555; font-size: 12px; margin-bottom: 20px; }
  </style>
</head>
<body>
  <h1>◉ Continuum</h1>
  <p class="meta">MCP: <code>http://localhost:${config.port}/mcp</code> · ${projects.length} projects · ${(0, db_js_1.countMemories)(db)} memories</p>
  ${rows || "<p style='color:#555'>No memories yet. Make a git commit to start.</p>"}
</body>
</html>`;
}
// ── CLI routing ───────────────────────────────────────────────────────────────
const [, , cmd, ...rest] = process.argv;
if (cmd === "--mcp-only" || rest.includes("--mcp-only")) {
    cmdStart(true);
}
else if (cmd === "init") {
    cmdInit();
}
else if (cmd === "start" || !cmd) {
    cmdStart();
}
else if (cmd === "status") {
    cmdStatus();
}
else if (cmd === "add" && rest.length >= 2) {
    const [project, ...parts] = rest;
    cmdAdd(parts.join(" "), project);
}
else if (cmd === "snapshot") {
    cmdSnapshot(rest[0]);
}
else if (cmd === "search" && rest.length > 0) {
    const db = (0, db_js_1.openDb)();
    const query = rest.join(" ");
    const allMems = (0, db_js_1.getAllMemories)(db, 500);
    const ranked = (0, search_js_1.rankByRelevance)(query, allMems, 10);
    if (ranked.length === 0) {
        console.log(`\n  ${yellow("!")} No memories found matching "${query}"\n`);
    }
    else {
        console.log(`\n  ${bold("◉ Search:")} ${gray(query)}\n`);
        console.log(`  Found ${green(String(ranked.length))} result(s):\n`);
        for (const r of ranked) {
            console.log(`  ${cyan("›")} ${r}`);
        }
        console.log();
    }
}
else if (cmd === "dna") {
    const db = (0, db_js_1.openDb)();
    const dna = (0, intelligence_js_1.getDeveloperDNA)(db);
    console.log(`\n  ${bold("◉ Developer DNA")}\n`);
    console.log(`  ${dim("Career span:")}  ${dna.oldestMemory ?? "N/A"} → ${dna.newestMemory ?? "now"}`);
    console.log(`  ${dim("Projects:")}     ${dna.totalProjects}`);
    console.log(`  ${dim("Memories:")}     ${dna.totalMemories}`);
    console.log(`  ${dim("Evolutions:")}   ${dna.evolutionCount}`);
    console.log(`  ${dim("Style:")}        ${dna.decisionStyle}\n`);
    if (dna.techStack.length > 0) {
        console.log(`  ${cyan("Core stack")} (used across projects):`);
        console.log(`  ${dna.techStack.join(", ")}\n`);
    }
    if (dna.topTags.length > 0) {
        console.log(`  ${cyan("Top technologies:")}`);
        for (const t of dna.topTags.slice(0, 10)) {
            const bar = green("█".repeat(Math.min(t.count, 20)));
            console.log(`  ${t.tag.padEnd(20)} ${bar} ${t.count}`);
        }
        console.log();
    }
    if (dna.patternStrength.length > 0) {
        console.log(`  ${cyan("Proven patterns")} (reinforced by experience):`);
        for (const p of dna.patternStrength) {
            console.log(`  ${green("✓")} ${p.pattern} ${gray(`(${p.reinforcements}x)`)}`);
        }
        console.log();
    }
}
else if (cmd === "sync") {
    const sub = rest[0];
    const db = (0, db_js_1.openDb)();
    if (sub === "init") {
        (0, sync_js_1.syncInit)();
    }
    else if (sub === "push") {
        (0, sync_js_1.syncPush)(db);
    }
    else if (sub === "pull") {
        (0, sync_js_1.syncPull)(db);
    }
    else {
        console.log(`  Usage: continuum sync <init|push|pull>`);
    }
}
else if (cmd === "--help" || cmd === "-h") {
    console.log(`
  ${bold("continuum")} — Universal AI memory daemon

  ${cyan("Commands:")}
    continuum init                    Detect projects + configure Claude Code & Cursor
    continuum start                   Start daemon + MCP server (port 3100)
    continuum status                  Show tracked projects and memory counts
    continuum snapshot [project]      Generate CONTINUUM.md — project consciousness
    continuum add <project> <text>    Manually save a memory
    continuum search <query>          Search all memories by keywords
    continuum dna                     Your developer profile and career stats
    continuum sync init               Setup GitHub sync (private repo)
    continuum sync push               Push memories to GitHub
    continuum sync pull               Pull memories from GitHub
    continuum --mcp-only              Stdio MCP (used by AI tools internally)

  ${cyan("MCP tools (7 tools, available in any AI tool):")}
    get_context                 Load project context at session start
    search_context              Search memories with TF-IDF ranking
    add_memory                  Save a decision or insight
    list_projects               List tracked projects
    cross_project_insights      Knowledge from other projects
    developer_dna               Your developer profile
    memory_timeline             Chronological knowledge evolution

  ${dim("After init, every git commit is automatically extracted and")}
  ${dim("injected into all your AI tools via MCP. Zero config.")}
`);
}
else {
    console.error(`  Unknown command: ${cmd}. Run continuum --help`);
    process.exit(1);
}
