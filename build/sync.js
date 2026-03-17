"use strict";
/**
 * Git-based cross-device sync.
 *
 * Memories are exported as JSON per project to a private GitHub repo.
 * No cloud backend. GitHub is the server. Free.
 *
 * Format: memories/<project>.json (one file per project, git-diffable)
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.syncInit = syncInit;
exports.syncPush = syncPush;
exports.syncPull = syncPull;
exports.syncAuto = syncAuto;
const child_process_1 = require("child_process");
const fs_1 = require("fs");
const path_1 = require("path");
const db_js_1 = require("./db.js");
const config_js_1 = require("./config.js");
const SYNC_DIR = (0, path_1.join)(config_js_1.CONFIG_DIR, "sync");
function git(args, cwd) {
    return (0, child_process_1.execSync)(`git -C "${cwd}" ${args}`, {
        encoding: "utf8",
        stdio: ["pipe", "pipe", "ignore"],
    }).trim();
}
function hasGhCli() {
    try {
        (0, child_process_1.execSync)("gh --version", { stdio: "ignore" });
        return true;
    }
    catch {
        return false;
    }
}
function getGhUser() {
    try {
        return (0, child_process_1.execSync)("gh api user --jq .login", {
            encoding: "utf8",
            stdio: ["pipe", "pipe", "ignore"],
        }).trim();
    }
    catch {
        return null;
    }
}
// ── Export memories as JSON files ──────────────────────────────────────────────
function exportMemories(db, outDir) {
    (0, fs_1.mkdirSync)(outDir, { recursive: true });
    const projects = (0, db_js_1.getProjects)(db);
    let total = 0;
    for (const project of projects) {
        const rows = db
            .prepare(`SELECT id, project, content, source, created_at, metadata
         FROM memories WHERE project = ? ORDER BY created_at ASC`)
            .all(project);
        if (rows.length === 0)
            continue;
        (0, fs_1.writeFileSync)((0, path_1.join)(outDir, `${project}.json`), JSON.stringify(rows, null, 2));
        total += rows.length;
    }
    return total;
}
// ── Import memories from JSON files ───────────────────────────────────────────
function importMemories(db, inDir) {
    if (!(0, fs_1.existsSync)(inDir))
        return 0;
    const files = (0, fs_1.readdirSync)(inDir).filter((f) => f.endsWith(".json"));
    let imported = 0;
    for (const file of files) {
        const raw = (0, fs_1.readFileSync)((0, path_1.join)(inDir, file), "utf8");
        const rows = JSON.parse(raw);
        for (const row of rows) {
            // Upsert — don't duplicate
            const exists = db
                .prepare(`SELECT 1 FROM memories WHERE id = ?`)
                .get(row.id);
            if (exists)
                continue;
            db.prepare(`INSERT INTO memories (id, project, content, source, created_at, metadata)
         VALUES (?, ?, ?, ?, ?, ?)`).run(row.id, row.project, row.content, row.source, row.created_at, row.metadata);
            imported++;
        }
    }
    return imported;
}
// ── Commands ──────────────────────────────────────────────────────────────────
async function syncInit() {
    if (!hasGhCli()) {
        console.error("  GitHub CLI (gh) is required for sync. Install: https://cli.github.com");
        process.exit(1);
    }
    const user = getGhUser();
    if (!user) {
        console.error("  Not logged into GitHub CLI. Run: gh auth login");
        process.exit(1);
    }
    const repoName = `${user}/continuum-memories`;
    // Check if repo already exists
    try {
        (0, child_process_1.execSync)(`gh repo view ${repoName} --json name`, { stdio: "ignore" });
        console.log(`  Repo ${repoName} already exists.`);
    }
    catch {
        // Create private repo
        console.log(`  Creating private repo: ${repoName}...`);
        (0, child_process_1.execSync)(`gh repo create ${repoName} --private --description "Continuum memory sync — auto-generated, do not edit manually"`, { stdio: ["pipe", "pipe", "ignore"] });
    }
    // Clone to sync dir
    if ((0, fs_1.existsSync)((0, path_1.join)(SYNC_DIR, ".git"))) {
        console.log("  Sync directory already initialized.");
    }
    else {
        (0, fs_1.mkdirSync)(SYNC_DIR, { recursive: true });
        (0, child_process_1.execSync)(`gh repo clone ${repoName} "${SYNC_DIR}" -- --depth=1`, {
            stdio: ["pipe", "pipe", "ignore"],
        });
    }
    // Update config
    const config = (0, config_js_1.loadConfig)();
    config.sync = { enabled: true, repo: repoName, autoSync: false };
    (0, config_js_1.saveConfig)(config);
    console.log(`  Sync initialized: ${repoName} (private)`);
    console.log(`  Run 'continuum sync push' to upload your memories.`);
}
async function syncPush(db) {
    if (!(0, fs_1.existsSync)((0, path_1.join)(SYNC_DIR, ".git"))) {
        console.error("  Sync not initialized. Run: continuum sync init");
        process.exit(1);
    }
    const memoriesDir = (0, path_1.join)(SYNC_DIR, "memories");
    const count = exportMemories(db, memoriesDir);
    if (count === 0) {
        console.log("  No memories to sync.");
        return;
    }
    try {
        git("add -A", SYNC_DIR);
        // Check if there are changes
        try {
            git("diff --cached --quiet", SYNC_DIR);
            console.log("  Already in sync. No new memories to push.");
            return;
        }
        catch {
            // Has changes — proceed
        }
        const date = new Date().toISOString().split("T")[0];
        git(`commit -m "sync: ${count} memories — ${date}"`, SYNC_DIR);
        git("push origin main", SYNC_DIR);
        console.log(`  Pushed ${count} memories to GitHub.`);
    }
    catch (error) {
        console.error("  Push failed:", error);
    }
}
async function syncPull(db) {
    if (!(0, fs_1.existsSync)((0, path_1.join)(SYNC_DIR, ".git"))) {
        console.error("  Sync not initialized. Run: continuum sync init");
        process.exit(1);
    }
    try {
        git("pull origin main", SYNC_DIR);
    }
    catch {
        console.log("  Nothing to pull.");
    }
    const memoriesDir = (0, path_1.join)(SYNC_DIR, "memories");
    const imported = importMemories(db, memoriesDir);
    if (imported === 0) {
        console.log("  Already up to date.");
    }
    else {
        console.log(`  Imported ${imported} new memories from remote.`);
    }
}
async function syncAuto(db) {
    if (!(0, fs_1.existsSync)((0, path_1.join)(SYNC_DIR, ".git")))
        return;
    const config = (0, config_js_1.loadConfig)();
    if (!config.sync?.autoSync)
        return;
    try {
        const memoriesDir = (0, path_1.join)(SYNC_DIR, "memories");
        exportMemories(db, memoriesDir);
        git("add -A", SYNC_DIR);
        try {
            git("diff --cached --quiet", SYNC_DIR);
        }
        catch {
            const date = new Date().toISOString().split("T")[0];
            git(`commit -m "auto-sync: ${date}"`, SYNC_DIR);
            git("push origin main", SYNC_DIR);
        }
    }
    catch {
        // Silent fail on auto-sync
    }
}
