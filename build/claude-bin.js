"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findClaudeBin = findClaudeBin;
exports.checkAuth = checkAuth;
const child_process_1 = require("child_process");
const fs_1 = require("fs");
const CANDIDATES = [
    "/usr/local/bin/claude",
    "/usr/bin/claude",
    `${process.env.HOME}/.local/bin/claude`,
    `${process.env.HOME}/.nvm/versions/node/*/bin/claude`,
];
function findClaudeBin() {
    // 1. $PATH first
    try {
        const which = (0, child_process_1.execSync)("which claude", { encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] }).trim();
        if (which && (0, fs_1.existsSync)(which))
            return which;
    }
    catch { }
    // 2. Known locations
    for (const candidate of CANDIDATES) {
        if ((0, fs_1.existsSync)(candidate))
            return candidate;
    }
    return null;
}
function checkAuth(bin) {
    try {
        const env = { ...process.env };
        delete env["CLAUDECODE"];
        delete env["CLAUDE_CODE"];
        (0, child_process_1.execSync)(`"${bin}" --version`, { encoding: "utf8", timeout: 5000, env, stdio: ["pipe", "pipe", "ignore"] });
        return true;
    }
    catch {
        return false;
    }
}
