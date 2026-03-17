import initSqlJs, { Database, SqlJsStatic } from "sql.js";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { join } from "path";
import { CONFIG_DIR } from "./config.js";

let _db: Database | null = null;
let _SQL: SqlJsStatic | null = null;

async function initSQL(): Promise<SqlJsStatic> {
  if (_SQL) return _SQL;
  _SQL = await initSqlJs();
  return _SQL;
}

export async function openDb(): Promise<Database> {
  if (_db) return _db;

  const SQL = await initSQL();
  mkdirSync(CONFIG_DIR, { recursive: true });
  const dbPath = join(CONFIG_DIR, "memories.db");

  let db: Database;
  if (existsSync(dbPath)) {
    const buffer = readFileSync(dbPath);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  // Create base table
  db.run(`
    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      project TEXT NOT NULL,
      content TEXT NOT NULL,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      metadata TEXT DEFAULT '{}'
    );
    CREATE INDEX IF NOT EXISTS idx_project ON memories(project);
    CREATE INDEX IF NOT EXISTS idx_created ON memories(project, created_at DESC);
  `);

  // Migrate: add evolution columns if missing
  const cols = db.exec("PRAGMA table_info(memories)");
  const colNames = new Set(cols[0].values.map((row: any[]) => row[1]));

  const migrations: [string, string][] = [
    ["importance", "ALTER TABLE memories ADD COLUMN importance REAL NOT NULL DEFAULT 50.0"],
    ["reinforced_count", "ALTER TABLE memories ADD COLUMN reinforced_count INTEGER NOT NULL DEFAULT 0"],
    ["last_reinforced", "ALTER TABLE memories ADD COLUMN last_reinforced TEXT"],
    ["tags", "ALTER TABLE memories ADD COLUMN tags TEXT DEFAULT '[]'"],
    ["superseded_by", "ALTER TABLE memories ADD COLUMN superseded_by TEXT"],
    ["sentiment", "ALTER TABLE memories ADD COLUMN sentiment TEXT DEFAULT 'neutral'"],
  ];

  for (const [col, sql] of migrations) {
    if (!colNames.has(col)) {
      db.run(sql);
    }
  }

  db.run(`
    CREATE INDEX IF NOT EXISTS idx_importance ON memories(project, importance DESC);
    CREATE INDEX IF NOT EXISTS idx_tags ON memories(tags);
  `);

  _db = db;

  // Save database on exit
  process.on('exit', () => {
    if (_db) {
      const data = _db.export();
      writeFileSync(dbPath, Buffer.from(data));
    }
  });

  return db;
}

export function addMemory(
  db: Database,
  memory: { id: string; project: string; content: string; source: string; metadata?: Record<string, unknown> }
): void {
  db.run(
    `INSERT OR REPLACE INTO memories (id, project, content, source, metadata)
     VALUES (?, ?, ?, ?, ?)`,
    [memory.id, memory.project, memory.content, memory.source, JSON.stringify(memory.metadata ?? {})]
  );
}

export function getContext(db: Database, project: string, limit = 20): string[] {
  const stmt = db.prepare(`SELECT content FROM memories WHERE project = ? ORDER BY created_at DESC LIMIT ?`);
  stmt.bind([project, limit]);
  const results = stmt.getAsObject({}) as any[];
  return results.map((r: any) => r.content as string);
}

export function searchMemories(db: Database, query: string, project?: string): string[] {
  const pattern = `%${query}%`;
  if (project) {
    const stmt = db.prepare(
      `SELECT content FROM memories WHERE project = ? AND content LIKE ? ORDER BY created_at DESC LIMIT 10`
    );
    stmt.bind([project, pattern]);
    const results = stmt.getAsObject({}) as any[];
    return results.map((r: any) => r.content as string);
  }
  const stmt = db.prepare(
    `SELECT content FROM memories WHERE content LIKE ? ORDER BY created_at DESC LIMIT 10`
  );
  stmt.bind([pattern]);
  const results = stmt.getAsObject({}) as any[];
  return results.map((r: any) => r.content as string);
}

export function getProjects(db: Database): string[] {
  const stmt = db.prepare(`SELECT DISTINCT project FROM memories ORDER BY project`);
  const rows = stmt.getAsObject({}) as any[];
  return rows.map((r: any) => r.project as string);
}

export function getMostRecentProject(db: Database): string | null {
  const stmt = db.prepare(
    `SELECT project FROM memories ORDER BY created_at DESC LIMIT 1`
  );
  const results = stmt.getAsObject({}) as any[];
  return results.length > 0 ? results[0].project as string : null;
}

export function getAllMemories(db: Database, limit = 500): string[] {
  const stmt = db.prepare(`SELECT content FROM memories ORDER BY created_at DESC LIMIT ?`);
  stmt.bind([limit]);
  const results = stmt.getAsObject({}) as any[];
  return results.map((r: any) => r.content as string);
}

export function countMemories(db: Database, project?: string): number {
  if (project) {
    const stmt = db.prepare(`SELECT COUNT(*) as n FROM memories WHERE project = ?`);
    stmt.bind([project]);
    const row = stmt.getAsObject({}) as any[];
    return row.length > 0 ? row[0].n as number : 0;
  }
  const stmt = db.prepare(`SELECT COUNT(*) as n FROM memories`);
  const row = stmt.getAsObject({}) as any[];
  return row.length > 0 ? row[0].n as number : 0;
}

// ── Evolution queries ──────────────────────────────────────────────────────────

export interface FullMemory {
  id: string;
  project: string;
  content: string;
  source: string;
  created_at: string;
  metadata: string;
  importance: number;
  reinforced_count: number;
  last_reinforced: string | null;
  tags: string;
  superseded_by: string | null;
  sentiment: string;
}

export function getFullMemories(db: Database, project?: string, limit = 200): FullMemory[] {
  let stmt;
  if (project) {
    stmt = db.prepare(
      `SELECT * FROM memories WHERE project = ? AND superseded_by IS NULL
       ORDER BY importance DESC, created_at DESC LIMIT ?`
    );
    stmt.bind([project, limit]);
  } else {
    stmt = db.prepare(
      `SELECT * FROM memories WHERE superseded_by IS NULL
       ORDER BY importance DESC, created_at DESC LIMIT ?`
    );
    stmt.bind([limit]);
  }
  return stmt.getAsObject({}) as FullMemory[];
}

export function reinforceMemory(db: Database, id: string, boost = 10): void {
  db.run(
    `UPDATE memories SET
       reinforced_count = reinforced_count + 1,
       last_reinforced = datetime('now'),
       importance = MIN(100, importance + ?)
     WHERE id = ?`,
    [boost, id]
  );
}

export function supersedeMemory(db: Database, oldId: string, newId: string): void {
  db.run(`UPDATE memories SET superseded_by = ? WHERE id = ?`, [newId, oldId]);
}

export function decayMemories(db: Database): number {
  db.run(
    `UPDATE memories SET importance = MAX(5, importance - 2)
     WHERE superseded_by IS NULL
       AND importance > 5
       AND last_reinforced IS NULL
       AND created_at < datetime('now', '-30 days')`
  );
  return db.getRowsModified();
}

export function getMemoriesByTag(db: Database, tag: string, limit = 20): FullMemory[] {
  const stmt = db.prepare(
    `SELECT * FROM memories
     WHERE tags LIKE ? AND superseded_by IS NULL
     ORDER BY importance DESC LIMIT ?`
  );
  stmt.bind([`%"${tag}"%`, limit]);
  return stmt.getAsObject({}) as FullMemory[];
}

export function getCrossProjectMemories(db: Database, tags: string[], excludeProject: string, limit = 10): FullMemory[] {
  const conditions = tags.map(() => `tags LIKE ?`).join(" OR ");
  if (!conditions) return [];
  const params = [...tags.map((t) => `%"${t}"%`), excludeProject, limit];
  const stmt = db.prepare(
    `SELECT * FROM memories
     WHERE (${conditions}) AND project != ? AND superseded_by IS NULL
     ORDER BY importance DESC LIMIT ?`
  );
  stmt.bind(params);
  return stmt.getAsObject({}) as FullMemory[];
}