"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startDaemon = startDaemon;
const fs_1 = require("fs");
const path_1 = require("path");
const crypto_1 = require("crypto");
const git_js_1 = require("./git.js");
const extractor_js_1 = require("./extractor.js");
const config_js_1 = require("./config.js");
const sync_js_1 = require("./sync.js");
const intelligence_js_1 = require("./intelligence.js");
const c = {
    green: (s) => `\x1b[32m${s}\x1b[0m`,
    cyan: (s) => `\x1b[36m${s}\x1b[0m`,
    gray: (s) => `\x1b[90m${s}\x1b[0m`,
    dim: (s) => `\x1b[2m${s}\x1b[0m`,
    yellow: (s) => `\x1b[33m${s}\x1b[0m`,
};
function getLastHash(project) {
    const path = (0, path_1.join)((0, config_js_1.getStateDir)(), `${project}.json`);
    if (!(0, fs_1.existsSync)(path))
        return undefined;
    try {
        return JSON.parse((0, fs_1.readFileSync)(path, "utf8")).lastHash;
    }
    catch {
        return undefined;
    }
}
function setLastHash(project, hash) {
    (0, fs_1.writeFileSync)((0, path_1.join)((0, config_js_1.getStateDir)(), `${project}.json`), JSON.stringify({ lastHash: hash }));
}
async function processProject(project, db, config, claudeBin) {
    if (!(0, git_js_1.isGitRepo)(project.path))
        return;
    const currentHash = (0, git_js_1.getCurrentHash)(project.path);
    if (!currentHash)
        return;
    const lastHash = getLastHash(project.name);
    if (lastHash === currentHash)
        return;
    const commits = (0, git_js_1.getNewCommits)(project.path, lastHash);
    if (commits.length === 0) {
        setLastHash(project.name, currentHash);
        return;
    }
    console.log(`\n  ${c.cyan("◉")} ${c.cyan(project.name)} — ${commits.length} new commit(s)`);
    for (const commit of [...commits].reverse()) {
        const t = new Date().toLocaleTimeString("en", { hour12: false });
        process.stdout.write(`  ${c.gray(t)}  ${c.dim(commit.hash.slice(0, 7))} ${c.gray(commit.message.slice(0, 55))} ...`);
        const extracted = (0, extractor_js_1.extractFromCommit)(commit, claudeBin, config.model);
        if (!extracted) {
            process.stdout.write(` ${c.gray("skip")}\n`);
            continue;
        }
        const items = [
            ...extracted.decisions.map((d) => `[decision] ${d}`),
            ...extracted.patterns.map((p) => `[pattern] ${p}`),
            extracted.summary ? `[commit] ${extracted.summary}` : "",
        ].filter(Boolean);
        const savedIds = [];
        for (const content of items) {
            const memId = (0, crypto_1.randomUUID)();
            savedIds.push(memId);
            // Store with tags and sentiment
            db.prepare(`INSERT OR REPLACE INTO memories (id, project, content, source, metadata, tags, sentiment)
         VALUES (?, ?, ?, ?, ?, ?, ?)`).run(memId, project.name, content, "git_commit", JSON.stringify({ hash: commit.hash, message: commit.message }), JSON.stringify(extracted.tags), extracted.sentiment);
        }
        // Run evolution detection on each new memory
        for (const memId of savedIds) {
            const row = db.prepare(`SELECT * FROM memories WHERE id = ?`).get(memId);
            if (row)
                (0, intelligence_js_1.processEvolution)(db, row);
        }
        process.stdout.write(` ${c.green("✓")} ${items.length} memories\n`);
    }
    setLastHash(project.name, currentHash);
    // Auto-sync after extraction
    (0, sync_js_1.syncAuto)(db).catch(() => { });
}
async function startDaemon(config, db, claudeBin) {
    console.log(`\n  ${c.dim("Watching")} ${config.projects.length} project(s)...\n`);
    // Initial scan of all projects
    for (const project of config.projects) {
        await processProject(project, db, config, claudeBin);
    }
    // Watch .git/COMMIT_EDITMSG for each project — fires on every commit
    for (const project of config.projects) {
        const commitMsgPath = (0, path_1.join)(project.path, ".git", "COMMIT_EDITMSG");
        if (!(0, fs_1.existsSync)(commitMsgPath)) {
            console.log(`  ${c.yellow("!")} ${project.name}: not a git repo yet, skipping watch`);
            continue;
        }
        (0, fs_1.watch)(commitMsgPath, () => {
            processProject(project, db, config, claudeBin).catch(console.error);
        });
        console.log(`  ${c.green("✓")} ${c.dim("watching")} ${project.name}`);
    }
    // Periodic rescan every 5 min (catches manual git pulls, etc.)
    setInterval(async () => {
        for (const project of config.projects) {
            await processProject(project, db, config, claudeBin);
        }
    }, 5 * 60 * 1000);
    // Memory maintenance every hour (temporal decay)
    setInterval(() => {
        const { decayed } = (0, intelligence_js_1.runMaintenance)(db);
        if (decayed > 0) {
            console.log(`  ${c.dim("⟳")} ${c.gray(`Memory maintenance: ${decayed} memories decayed`)}`);
        }
    }, 60 * 60 * 1000);
}
