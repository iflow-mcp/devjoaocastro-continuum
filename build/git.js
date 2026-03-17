"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isGitRepo = isGitRepo;
exports.getCurrentHash = getCurrentHash;
exports.getNewCommits = getNewCommits;
const child_process_1 = require("child_process");
function isGitRepo(path) {
    try {
        (0, child_process_1.execSync)(`git -C "${path}" rev-parse --git-dir`, { stdio: "ignore" });
        return true;
    }
    catch {
        return false;
    }
}
function getCurrentHash(path) {
    try {
        return (0, child_process_1.execSync)(`git -C "${path}" rev-parse HEAD`, {
            encoding: "utf8",
            stdio: ["pipe", "pipe", "ignore"],
        }).trim();
    }
    catch {
        return null;
    }
}
function getNewCommits(path, sinceHash) {
    try {
        const rangeArg = sinceHash ? `${sinceHash}..HEAD` : "-5";
        const logCmd = sinceHash
            ? `git -C "${path}" log ${rangeArg} --format="%H|%s|%an" --no-merges`
            : `git -C "${path}" log ${rangeArg} --format="%H|%s|%an" --no-merges`;
        const output = (0, child_process_1.execSync)(logCmd, {
            encoding: "utf8",
            stdio: ["pipe", "pipe", "ignore"],
        }).trim();
        if (!output)
            return [];
        return output
            .split("\n")
            .filter(Boolean)
            .map((line) => {
            const [hash, message, author] = line.split("|");
            let diff = "";
            try {
                diff = (0, child_process_1.execSync)(`git -C "${path}" show ${hash} --format="" --unified=2`, {
                    encoding: "utf8",
                    stdio: ["pipe", "pipe", "ignore"],
                    maxBuffer: 200 * 1024,
                }).slice(0, 4000); // cap at 4KB
            }
            catch { }
            return { hash, message: message ?? "", author: author ?? "", diff };
        });
    }
    catch {
        return [];
    }
}
