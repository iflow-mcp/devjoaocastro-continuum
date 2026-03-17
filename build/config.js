"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CONFIG_DIR = exports.HOME = void 0;
exports.loadConfig = loadConfig;
exports.saveConfig = saveConfig;
exports.getStateDir = getStateDir;
const fs_1 = require("fs");
const path_1 = require("path");
exports.HOME = process.env.HOME ?? "";
exports.CONFIG_DIR = (0, path_1.join)(exports.HOME, ".continuum");
const CONFIG_PATH = (0, path_1.join)(exports.CONFIG_DIR, "config.json");
const DEFAULTS = {
    projects: [],
    port: 3100,
    model: "claude-haiku-4-5-20251001",
    ignore: [".env", "*.pem", "*.key", "*.p12", "*secret*", "*password*", "*token*", "node_modules", ".git", "dist", ".next"],
};
function loadConfig() {
    if (!(0, fs_1.existsSync)(CONFIG_PATH))
        return { ...DEFAULTS };
    try {
        return { ...DEFAULTS, ...JSON.parse((0, fs_1.readFileSync)(CONFIG_PATH, "utf8")) };
    }
    catch {
        return { ...DEFAULTS };
    }
}
function saveConfig(config) {
    (0, fs_1.mkdirSync)(exports.CONFIG_DIR, { recursive: true });
    (0, fs_1.writeFileSync)(CONFIG_PATH, JSON.stringify(config, null, 2));
}
function getStateDir() {
    const dir = (0, path_1.join)(exports.CONFIG_DIR, "state");
    (0, fs_1.mkdirSync)(dir, { recursive: true });
    return dir;
}
