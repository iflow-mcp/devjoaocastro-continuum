"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createHttpHandler = createHttpHandler;
exports.runStdioMcp = runStdioMcp;
const crypto_1 = require("crypto");
const db_js_1 = require("./db.js");
const search_js_1 = require("./search.js");
const intelligence_js_1 = require("./intelligence.js");
const PROTOCOL_VERSION = "2025-03-26";
const SERVER_INFO = { name: "continuum", version: "0.1.0" };
const TOOLS = [
    {
        name: "get_context",
        description: "Load memory and context for the current project. Call this at the start of any conversation to recall past decisions, patterns, and insights. Returns the most recent memories grouped by project.",
        inputSchema: {
            type: "object",
            properties: {
                project: {
                    type: "string",
                    description: "Project name (e.g. 'pulso', 'claude-local'). Omit to get context from all projects.",
                },
                limit: {
                    type: "number",
                    description: "Max number of memories to return per project (default: 15)",
                },
            },
        },
    },
    {
        name: "search_context",
        description: "Search through all saved memories and decisions using keywords.",
        inputSchema: {
            type: "object",
            properties: {
                query: { type: "string", description: "Keywords to search for" },
                project: { type: "string", description: "Limit search to a specific project (optional)" },
            },
            required: ["query"],
        },
    },
    {
        name: "add_memory",
        description: "Save an important decision, insight, or pattern for future sessions. Use this when a significant architectural choice or non-obvious decision is made.",
        inputSchema: {
            type: "object",
            properties: {
                content: { type: "string", description: "The decision or insight to remember" },
                project: { type: "string", description: "Project this memory belongs to" },
            },
            required: ["content", "project"],
        },
    },
    {
        name: "list_projects",
        description: "List all projects Continuum is tracking, with memory counts.",
        inputSchema: { type: "object", properties: {} },
    },
    {
        name: "cross_project_insights",
        description: "Get relevant knowledge from OTHER projects that applies to the current one. Continuum detects shared technologies and patterns across your projects and surfaces what you learned elsewhere.",
        inputSchema: {
            type: "object",
            properties: {
                project: { type: "string", description: "Current project name — insights from other projects will be returned" },
            },
            required: ["project"],
        },
    },
    {
        name: "developer_dna",
        description: "Your developer profile — technologies you use most, decision patterns, career stats, and how your knowledge has evolved over time. A living portrait of how you build software.",
        inputSchema: { type: "object", properties: {} },
    },
    {
        name: "memory_timeline",
        description: "Get a chronological timeline of your knowledge evolution — decisions made, patterns established, knowledge that was reinforced or superseded over time.",
        inputSchema: {
            type: "object",
            properties: {
                limit: { type: "number", description: "Number of timeline events (default: 20)" },
            },
        },
    },
];
function ok(id, result) {
    return { jsonrpc: "2.0", id, result };
}
function rpcErr(id, code, message) {
    return { jsonrpc: "2.0", id, error: { code, message } };
}
async function dispatch(req, db) {
    const { id, method, params = {} } = req;
    switch (method) {
        case "initialize":
            return ok(id, {
                protocolVersion: PROTOCOL_VERSION,
                capabilities: { tools: {} },
                serverInfo: SERVER_INFO,
            });
        case "notifications/initialized":
        case "ping":
            return ok(id, {});
        case "tools/list":
            return ok(id, { tools: TOOLS });
        case "tools/call": {
            const toolName = params["name"];
            const args = (params["arguments"] ?? {});
            switch (toolName) {
                case "get_context": {
                    const project = args["project"];
                    const limit = Math.min(args["limit"] ?? 15, 50);
                    if (!project) {
                        const projects = (0, db_js_1.getProjects)(db);
                        if (projects.length === 0) {
                            return ok(id, {
                                content: [{ type: "text", text: "No context yet. Continuum is watching — make a commit to start building memory." }],
                            });
                        }
                        const perProject = Math.max(Math.ceil(limit / projects.length), 5);
                        const sections = projects
                            .map((p) => {
                            const mems = (0, db_js_1.getContext)(db, p, perProject);
                            return mems.length ? `## ${p}\n${mems.join("\n")}` : null;
                        })
                            .filter(Boolean)
                            .join("\n\n");
                        return ok(id, { content: [{ type: "text", text: sections || "No memories yet." }] });
                    }
                    const memories = (0, db_js_1.getContext)(db, project, limit);
                    const text = memories.length
                        ? `## ${project}\n\n${memories.join("\n")}`
                        : `No context found for "${project}" yet. Continuum will extract it automatically after the next commit.`;
                    return ok(id, { content: [{ type: "text", text }] });
                }
                case "search_context": {
                    const query = args["query"];
                    const project = args["project"];
                    if (!query?.trim())
                        return rpcErr(id, -32602, "query is required");
                    // Get candidate pool then rank by TF-IDF
                    const candidates = (0, db_js_1.searchMemories)(db, query, project);
                    const allMemories = project ? (0, db_js_1.getContext)(db, project, 200) : (0, db_js_1.getAllMemories)(db, 200);
                    const pool = [...new Set([...candidates, ...allMemories])];
                    const ranked = (0, search_js_1.rankByRelevance)(query, pool);
                    const text = ranked.length ? ranked.join("\n") : `No memories found matching "${query}".`;
                    return ok(id, { content: [{ type: "text", text }] });
                }
                case "add_memory": {
                    const content = args["content"];
                    const project = args["project"];
                    if (!content?.trim() || !project?.trim())
                        return rpcErr(id, -32602, "content and project are required");
                    (0, db_js_1.addMemory)(db, { id: (0, crypto_1.randomUUID)(), project, content: content.trim(), source: "manual" });
                    return ok(id, { content: [{ type: "text", text: `Saved to ${project}` }] });
                }
                case "list_projects": {
                    const projects = (0, db_js_1.getProjects)(db);
                    if (projects.length === 0)
                        return ok(id, { content: [{ type: "text", text: "No projects tracked yet." }] });
                    const lines = projects.map((p) => `${p} (${(0, db_js_1.countMemories)(db, p)} memories)`);
                    return ok(id, { content: [{ type: "text", text: lines.join("\n") }] });
                }
                case "cross_project_insights": {
                    const project = args["project"];
                    if (!project?.trim())
                        return rpcErr(id, -32602, "project is required");
                    const insights = (0, intelligence_js_1.getCrossProjectInsights)(db, project);
                    if (insights.length === 0) {
                        return ok(id, {
                            content: [{ type: "text", text: `No cross-project insights yet for "${project}". Build more memories across projects.` }],
                        });
                    }
                    const lines = insights.map((i) => `**From ${i.fromProject}:** ${i.memory}\n  _${i.relevance}_`);
                    return ok(id, {
                        content: [{ type: "text", text: `## Cross-project insights for ${project}\n\n${lines.join("\n\n")}` }],
                    });
                }
                case "developer_dna": {
                    const dna = (0, intelligence_js_1.getDeveloperDNA)(db);
                    const sections = [
                        `## Developer DNA\n`,
                        `**Career span:** ${dna.oldestMemory ?? "N/A"} → ${dna.newestMemory ?? "now"}`,
                        `**Projects:** ${dna.totalProjects} | **Memories:** ${dna.totalMemories} | **Evolutions:** ${dna.evolutionCount}`,
                        `**Style:** ${dna.decisionStyle}\n`,
                        dna.techStack.length > 0
                            ? `**Core stack** (used across projects): ${dna.techStack.join(", ")}`
                            : "",
                        dna.topTags.length > 0
                            ? `**Top technologies:\n${dna.topTags.map((t) => `  ${t.tag} (${t.count}x)`).join("\n")}`
                            : "",
                        dna.patternStrength.length > 0
                            ? `**Proven patterns** (reinforced by experience):\n${dna.patternStrength.map((p) => `  ${p.pattern} (${p.reinforcements}x) reinforced)`).join("\n")}`
                            : "",
                    ].filter(Boolean);
                    return ok(id, { content: [{ type: "text", text: sections.join("\n") }] });
                }
                case "memory_timeline": {
                    const limit = Math.min(args["limit"] ?? 20, 50);
                    const events = (0, intelligence_js_1.getTimeline)(db, limit);
                    if (events.length === 0) {
                        return ok(id, { content: [{ type: "text", text: "No timeline events yet." }] });
                    }
                    const lines = events.map((e) => {
                        const icon = e.type === "milestone" ? "★" : e.type === "evolution" ? "↻" : e.type === "pattern" ? "◆" : "◉";
                        return `${icon} **${e.date}** [${e.project}] ${e.content}`;
                    });
                    return ok(id, {
                        content: [{ type: "text", text: `## Knowledge Timeline\n\n${lines.join("\n")}` }],
                    });
                }
                default:
                    return rpcErr(id, -32602, `Unknown tool: ${toolName}`);
            }
        }
        default:
            return rpcErr(id, -32601, `Method not found: ${method}`);
    }
}
// ── HTTP transport (for continuum start) ──────────────────────────────────────
function createHttpHandler(db) {
    const cors = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
    };
    return async function handleHttp(req) {
        if (req.method === "OPTIONS")
            return new Response(null, { status: 204, headers: cors });
        try {
            const body = (await req.json());
            const result = await dispatch(body, db);
            return Response.json(result, { headers: cors });
        }
        catch {
            return Response.json(rpcErr(null, -32700, "Parse error"), { status: 400, headers: cors });
        }
    };
}
// ── Stdio transport (for bunx continuum --mcp-only) ───────────────────────────
async function runStdioMcp(db) {
    process.stdin.setEncoding("utf8");
    let buf = "";
    process.stdin.on("data", async (chunk) => {
        buf += chunk;
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed)
                continue;
            try {
                const req = JSON.parse(trimmed);
                const result = await dispatch(req, db);
                // Skip null responses (notifications)
                if (result !== null) {
                    process.stdout.write(JSON.stringify(result) + "\n");
                }
            }
            catch {
                process.stdout.write(JSON.stringify(rpcErr(null, -32700, "Parse error")) + "\n");
            }
        }
    });
    process.stdin.on("end", () => process.exit(0));
}
