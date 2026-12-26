import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import { STORAGE_DIRS, ensureStorageDirs } from './config.js';

const DB_FILE = path.join(STORAGE_DIRS.db, 'library.sqlite');

let dbInstance: Database | null = null;
let sqlModule: Awaited<ReturnType<typeof initSqlJs>> | null = null;

function createSchema(db: Database): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS imported_games (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      file_name TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      accent TEXT NOT NULL DEFAULT '#E11D48',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_favorites (
      game_id TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_progress (
      game_id TEXT PRIMARY KEY,
      best_score INTEGER NOT NULL DEFAULT 0,
      last_score INTEGER NOT NULL DEFAULT 0,
      level INTEGER NOT NULL DEFAULT 1,
      play_count INTEGER NOT NULL DEFAULT 0,
      saved_state TEXT,
      last_played_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_history (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL,
      game_title TEXT NOT NULL,
      category TEXT NOT NULL,
      score INTEGER NOT NULL DEFAULT 0,
      played_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS code_projects (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      language TEXT NOT NULL,
      code TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      size_bytes INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS videos (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      filename TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      duration_sec REAL NOT NULL DEFAULT 0,
      last_position_sec REAL NOT NULL DEFAULT 0,
      folder TEXT NOT NULL DEFAULT 'General',
      playlist TEXT NOT NULL DEFAULT '',
      favorite INTEGER NOT NULL DEFAULT 0,
      thumbnail_data TEXT,
      created_at INTEGER NOT NULL,
      last_watched_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS music_tracks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL DEFAULT 'Unknown Artist',
      album TEXT NOT NULL DEFAULT 'Personal Library',
      filename TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      duration_sec REAL NOT NULL DEFAULT 0,
      last_position_sec REAL NOT NULL DEFAULT 0,
      playlist TEXT NOT NULL DEFAULT '',
      favorite INTEGER NOT NULL DEFAULT 0,
      cover_data TEXT,
      play_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      last_played_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS playlists (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      media_type TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

export async function getDb(): Promise<Database> {
  if (dbInstance) return dbInstance;
  ensureStorageDirs();
  if (!sqlModule) {
    sqlModule = await initSqlJs();
  }
  const isNewDb = !fs.existsSync(DB_FILE);
  if (!isNewDb) {
    const fileBuf = fs.readFileSync(DB_FILE);
    dbInstance = new sqlModule.Database(fileBuf);
  } else {
    dbInstance = new sqlModule.Database();
  }
  createSchema(dbInstance);
  if (isNewDb) persistDb();
  return dbInstance;
}

export function persistDb(): void {
  if (!dbInstance) return;
  ensureStorageDirs();
  const data = dbInstance.export();
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  try {
    fs.writeFileSync(tmpFile, Buffer.from(data));
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // Ignore cleanup error
    }
    throw err;
  }
}

export function queryAll<T = Record<string, SqlValue>>(
  db: Database,
  sql: string,
  params: SqlValue[] = []
): T[] {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as unknown as T);
    }
    return rows;
  } finally {
    stmt.free();
  }
}

export function queryOne<T = Record<string, SqlValue>>(
  db: Database,
  sql: string,
  params: SqlValue[] = []
): T | null {
  const rows = queryAll<T>(db, sql, params);
  return rows.length > 0 ? rows[0] : null;
}

export async function wipeAndReinitDb(): Promise<void> {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
  if (fs.existsSync(DB_FILE)) {
    fs.unlinkSync(DB_FILE);
  }
  const tmpFile = `${DB_FILE}.tmp`;
  if (fs.existsSync(tmpFile)) {
    fs.unlinkSync(tmpFile);
  }
  ensureStorageDirs();
  await getDb();
}
