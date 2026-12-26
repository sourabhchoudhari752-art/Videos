import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  clearFailedAttempts,
  createSession,
  extractBearerToken,
  isRateLimited,
  recordFailedAttempt,
  requireAuth,
  revokeAllSessions,
  revokeSession,
  signMediaToken,
  verifyCredentials,
  verifyMediaToken,
} from './server/auth.js';
import {
  STORAGE_DIRS,
  ensureStorageDirs,
  safeResolveWithin,
  sanitizeFileExt,
} from './server/config.js';
import { executeLocalCode, getAvailableRuntimes } from './server/codeRunner.js';
import { getDb, persistDb, queryAll, queryOne, wipeAndReinitDb } from './server/db.js';
import {
  cleanupTmpDir,
  getStorageOverview,
  hasDiskSpaceFor,
  wipeManagedStorageFiles,
} from './server/storage.js';

ensureStorageDirs();
cleanupTmpDir();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '5mb' }));

// Allowed extensions
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.mkv', '.m4v', '.ogg']);
const MUSIC_EXTS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac']);
const GAME_EXTS = new Set(['.html', '.htm']);

// Multer temp storage inside hub_storage/tmp
const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureStorageDirs();
    cb(null, STORAGE_DIRS.tmp);
  },
  filename: (_req, file, cb) => {
    const id = crypto.randomUUID();
    const ext = path.extname(file.originalname || '').toLowerCase().replace(/[^a-z0-9.]/g, '');
    cb(null, `${id}${ext}`);
  },
});

const upload = multer({
  storage: uploadStorage,
  limits: {
    fileSize: 10 * 1024 * 1024 * 1024, // 10 GB single-file safety cap inside 100 GB managed storage
  },
});

function unlinkQuiet(filePath: string | undefined): void {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // Ignore
  }
}

function moveUploadedFile(srcPath: string, destPath: string): void {
  try {
    fs.renameSync(srcPath, destPath);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EXDEV') {
      fs.copyFileSync(srcPath, destPath);
      unlinkQuiet(srcPath);
    } else {
      throw err;
    }
  }
}

const VIDEO_MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.ogg': 'video/ogg',
};

const MUSIC_MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
};

function resolveMediaMime(ext: string, rawMime: string | undefined, map: Record<string, string>, fallback: string): string {
  if (map[ext]) return map[ext];
  if (rawMime && (rawMime.startsWith('video/') || rawMime.startsWith('audio/'))) return rawMime;
  return fallback;
}

const MAX_STREAM_CHUNK = 4 * 1024 * 1024; // 4 MB chunks keep proxy streaming smooth & avoid 32 MB response cutoffs

function streamMediaWithRange(req: Request, res: Response, filePath: string, mimeType: string): void {
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Media file not found' });
    return;
  }
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const sendStream = (opts?: { start: number; end: number }) => {
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(filePath, opts);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
      else res.destroy();
    });
    res.on('close', () => {
      if (!stream.destroyed) stream.destroy();
    });
    stream.pipe(res);
  };

  if (range) {
    if (fileSize === 0) {
      res.status(416).setHeader('Content-Range', `bytes */0`).end();
      return;
    }
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }

    let start: number;
    let end: number;
    if (!match[1] && match[2]) {
      // Suffix byte-range request: e.g. bytes=-512 (last 512 bytes)
      const suffix = Number(match[2]);
      if (!Number.isFinite(suffix) || suffix <= 0) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      start = Math.max(0, fileSize - suffix);
      end = fileSize - 1;
    } else {
      start = Number(match[1]);
      end = match[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
    }

    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= fileSize || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }

    // Cap overly large range responses at 4 MB so reverse proxies never drop large video streams
    if (end - start + 1 > MAX_STREAM_CHUNK) {
      end = Math.min(fileSize - 1, start + MAX_STREAM_CHUNK - 1);
    }

    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
    res.setHeader('Content-Length', end - start + 1);
    res.setHeader('Content-Type', mimeType);
    sendStream({ start, end });
  } else if (req.method !== 'HEAD' && fileSize > MAX_STREAM_CHUNK) {
    // Serve first 4 MB chunk as 206 so even clients omitting Range don't hit proxy response limits
    const end = MAX_STREAM_CHUNK - 1;
    res.status(206);
    res.setHeader('Content-Range', `bytes 0-${end}/${fileSize}`);
    res.setHeader('Content-Length', end + 1);
    res.setHeader('Content-Type', mimeType);
    sendStream({ start: 0, end });
  } else {
    res.status(200);
    res.setHeader('Content-Length', fileSize);
    res.setHeader('Content-Type', mimeType);
    sendStream();
  }
}

function hasMp4TrailingMoov(filePath: string): boolean {
  let fd: number | null = null;
  try {
    const stat = fs.statSync(filePath);
    if (stat.size < 16) return false;
    fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(16);
    let offset = 0;
    let mdatOffset = -1;
    let moovOffset = -1;
    let steps = 0;
    while (offset < stat.size && steps < 32) {
      const read = fs.readSync(fd, buf, 0, 16, offset);
      if (read < 8) break;
      let size = buf.readUInt32BE(0);
      const type = buf.subarray(4, 8).toString('ascii');
      let hdr = 8;
      if (size === 1) {
        if (read < 16) break;
        size = Number(buf.readBigUInt64BE(8));
        hdr = 16;
      } else if (size === 0) {
        size = stat.size - offset;
      }
      if (type === 'mdat' && mdatOffset === -1) mdatOffset = offset;
      if (type === 'moov' && moovOffset === -1) moovOffset = offset;
      if (size < hdr) break;
      offset += size;
      steps++;
    }
    return mdatOffset !== -1 && moovOffset !== -1 && moovOffset > mdatOffset;
  } catch {
    return false;
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

function probeVideoInfo(filePath: string): {
  videoCodec: string;
  pixFmt: string;
  audioCodec: string;
  durationSec: number;
} {
  try {
    const out = execFileSync(
      'ffprobe',
      ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', filePath],
      { encoding: 'utf8', timeout: 10000 }
    );
    const parsed = JSON.parse(out) as {
      format?: { duration?: string };
      streams?: Array<{ codec_type?: string; codec_name?: string; pix_fmt?: string }>;
    };
    const vStream = parsed.streams?.find((s) => s.codec_type === 'video');
    const aStream = parsed.streams?.find((s) => s.codec_type === 'audio');
    const dur = Number(parsed.format?.duration);
    return {
      videoCodec: String(vStream?.codec_name || '').toLowerCase(),
      pixFmt: String(vStream?.pix_fmt || '').toLowerCase(),
      audioCodec: String(aStream?.codec_name || '').toLowerCase(),
      durationSec: Number.isFinite(dur) && dur > 0 ? dur : 0,
    };
  } catch {
    return { videoCodec: '', pixFmt: '', audioCodec: '', durationSec: 0 };
  }
}

function ensureMp4Faststart(filePath: string, ext: string): number | null {
  if (ext !== '.mp4' && ext !== '.m4v' && ext !== '.mov') return null;
  if (!hasMp4TrailingMoov(filePath)) return null;
  const tmpOut = `${filePath}.${process.pid}.${Date.now()}.faststart.mp4`;
  try {
    execFileSync(
      'ffmpeg',
      ['-y', '-v', 'error', '-i', filePath, '-map', '0', '-c', 'copy', '-movflags', '+faststart', tmpOut],
      { timeout: 60000 }
    );
    if (fs.existsSync(tmpOut) && fs.statSync(tmpOut).size > 0) {
      moveUploadedFile(tmpOut, filePath);
      return fs.statSync(filePath).size;
    }
  } catch {
    unlinkQuiet(tmpOut);
  }
  unlinkQuiet(tmpOut);
  return null;
}

// ---------- Health ----------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mode: 'offline-local' });
});

// ---------- Auth ----------
app.post('/api/auth/login', (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'local';
  const rate = isRateLimited(ip);
  if (rate.limited) {
    res.status(429).json({
      error: `Too many failed attempts. Please wait ${rate.retryAfterSec} seconds.`,
    });
    return;
  }

  const { username, password } = req.body ?? {};
  if (!verifyCredentials(username, password)) {
    recordFailedAttempt(ip);
    res.status(401).json({ error: 'Invalid username or password.' });
    return;
  }

  clearFailedAttempts(ip);
  const { token, expiresAt } = createSession(String(username).trim());
  res.json({
    token,
    expiresAt,
    user: { username: String(username).trim(), role: 'owner' },
  });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({
    user: {
      username: (req as Request & { hubUser?: string }).hubUser || 'Lenovo',
      role: 'owner',
    },
  });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  revokeSession(extractBearerToken(req));
  res.json({ ok: true });
});

// ---------- Signed Media Streaming Routes ----------
app.get('/api/media/video/:id', async (req, res) => {
  const id = String(req.params.id);
  const token = typeof req.query.token === 'string' ? req.query.token : undefined;
  if (!verifyMediaToken(token, 'video', id)) {
    res.status(401).json({ error: 'Invalid or expired media token' });
    return;
  }
  const db = await getDb();
  const row = queryOne<{ stored_name: string; mime_type: string }>(
    db,
    'SELECT stored_name, mime_type FROM videos WHERE id = ?',
    [id]
  );
  if (!row) {
    res.status(404).json({ error: 'Video not found' });
    return;
  }
  try {
    const filePath = safeResolveWithin(STORAGE_DIRS.videos, row.stored_name);
    streamMediaWithRange(req, res, filePath, row.mime_type || 'video/mp4');
  } catch {
    res.status(400).json({ error: 'Invalid file path' });
  }
});

app.get('/api/media/music/:id', async (req, res) => {
  const id = String(req.params.id);
  const token = typeof req.query.token === 'string' ? req.query.token : undefined;
  if (!verifyMediaToken(token, 'music', id)) {
    res.status(401).json({ error: 'Invalid or expired media token' });
    return;
  }
  const db = await getDb();
  const row = queryOne<{ stored_name: string; mime_type: string }>(
    db,
    'SELECT stored_name, mime_type FROM music_tracks WHERE id = ?',
    [id]
  );
  if (!row) {
    res.status(404).json({ error: 'Track not found' });
    return;
  }
  try {
    const filePath = safeResolveWithin(STORAGE_DIRS.music, row.stored_name);
    streamMediaWithRange(req, res, filePath, row.mime_type || 'audio/mpeg');
  } catch {
    res.status(400).json({ error: 'Invalid file path' });
  }
});

const SANDBOX_GAME_SHIM = `<script>(function(){try{var makeMem=function(){var m=new Map();return{get length(){return m.size},key:function(i){return Array.from(m.keys())[i]||null},getItem:function(k){return m.has(String(k))?m.get(String(k)):null},setItem:function(k,v){m.set(String(k),String(v))},removeItem:function(k){m.delete(String(k))},clear:function(){m.clear()}}};try{var t=window.localStorage;t.getItem('__x')}catch(_){try{Object.defineProperty(window,'localStorage',{value:makeMem(),configurable:true})}catch(__){}}try{var s=window.sessionStorage;s.getItem('__x')}catch(_){try{Object.defineProperty(window,'sessionStorage',{value:makeMem(),configurable:true})}catch(__){}}try{void document.cookie}catch(_){var _c='';try{Object.defineProperty(document,'cookie',{get:function(){return _c},set:function(v){_c=String(v)},configurable:true})}catch(__){}}try{void window.indexedDB}catch(_){try{Object.defineProperty(window,'indexedDB',{value:undefined,configurable:true})}catch(__){}}window.open=function(){return null};window.alert=function(){};window.confirm=function(){return false};window.prompt=function(){return null};window.addEventListener('unhandledrejection',function(e){try{e.preventDefault()}catch(_){}});}catch(_){}})();</script>`;
const SANDBOX_SHIM_BUF = Buffer.from(SANDBOX_GAME_SHIM, 'utf8');

function findShimInsertOffset(filePath: string): number {
  let fd: number | null = null;
  try {
    fd = fs.openSync(filePath, 'r');
    const probe = Buffer.alloc(4096);
    const n = fs.readSync(fd, probe, 0, probe.length, 0);
    const head = probe.subarray(0, n).toString('utf8');
    const headMatch = /<head[^>]*>/i.exec(head);
    if (headMatch) return Buffer.byteLength(head.slice(0, headMatch.index + headMatch[0].length), 'utf8');
    const htmlMatch = /<html[^>]*>/i.exec(head);
    if (htmlMatch) return Buffer.byteLength(head.slice(0, htmlMatch.index + htmlMatch[0].length), 'utf8');
    const docMatch = /<!doctype[^>]*>/i.exec(head);
    if (docMatch) return Buffer.byteLength(head.slice(0, docMatch.index + docMatch[0].length), 'utf8');
  } catch {
    // Fallback to byte 0
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
  }
  return 0;
}

app.get('/api/media/game/:id', async (req, res) => {
  const id = String(req.params.id);
  const token = typeof req.query.token === 'string' ? req.query.token : undefined;
  if (!verifyMediaToken(token, 'game', id)) {
    res.status(401).json({ error: 'Invalid or expired game token' });
    return;
  }
  const db = await getDb();
  const row = queryOne<{ file_name: string }>(
    db,
    'SELECT file_name FROM imported_games WHERE id = ?',
    [id]
  );
  if (!row) {
    res.status(404).json({ error: 'Imported game not found' });
    return;
  }
  try {
    const filePath = safeResolveWithin(STORAGE_DIRS.imported_games, row.file_name);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Game file missing from storage' });
      return;
    }
    const stat = fs.statSync(filePath);
    const insertAt = findShimInsertOffset(filePath);
    const totalLen = stat.size + SANDBOX_SHIM_BUF.length;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Length', String(totalLen));
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: data:; worker-src blob: data:; child-src blob: data:; style-src 'unsafe-inline' blob: data:; img-src data: blob:; media-src data: blob:; font-src data: blob:; connect-src data: blob:; object-src 'none'; base-uri 'none'; form-action 'none';"
    );
    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const sendStream = (opts: { start?: number; end?: number }, onDone: () => void) => {
      const rs = fs.createReadStream(filePath, opts);
      rs.on('error', () => res.destroy());
      res.on('close', () => {
        if (!rs.destroyed) rs.destroy();
      });
      rs.on('end', onDone);
      rs.pipe(res, { end: false });
    };

    if (insertAt > 0 && insertAt < stat.size) {
      sendStream({ start: 0, end: insertAt - 1 }, () => {
        res.write(SANDBOX_SHIM_BUF);
        sendStream({ start: insertAt }, () => res.end());
      });
    } else {
      res.write(SANDBOX_SHIM_BUF);
      sendStream({}, () => res.end());
    }
  } catch {
    res.status(400).json({ error: 'Invalid game path' });
  }
});

// ---------- All Routes Below Require Authentication ----------
app.use('/api', requireAuth);

// ---------- Storage Overview ----------
app.get('/api/storage', (_req, res) => {
  res.json(getStorageOverview());
});

// ---------- Game Library State (Favorites, Progress, History, Imported) ----------
app.get('/api/games/state', async (_req, res) => {
  const db = await getDb();
  const favorites = queryAll<{ game_id: string }>(db, 'SELECT game_id FROM game_favorites ORDER BY created_at DESC');
  const progress = queryAll<{
    game_id: string;
    best_score: number;
    last_score: number;
    level: number;
    play_count: number;
    saved_state: string | null;
    last_played_at: number;
  }>(db, 'SELECT * FROM game_progress ORDER BY last_played_at DESC');
  const history = queryAll<{
    id: string;
    game_id: string;
    game_title: string;
    category: string;
    score: number;
    played_at: number;
  }>(db, 'SELECT * FROM game_history ORDER BY played_at DESC LIMIT 100');
  const imported = queryAll<{
    id: string;
    title: string;
    category: string;
    description: string;
    file_name: string;
    size_bytes: number;
    accent: string;
    created_at: number;
    updated_at: number;
  }>(db, 'SELECT * FROM imported_games ORDER BY created_at DESC');

  res.json({
    favorites: favorites.map((f) => f.game_id),
    progress,
    history,
    imported: imported.map((g) => ({
      ...g,
      playUrl: `/api/media/game/${encodeURIComponent(g.id)}?token=${encodeURIComponent(signMediaToken('game', g.id))}`,
    })),
  });
});

app.post('/api/games/favorite', async (req, res) => {
  const { gameId, favorite } = req.body ?? {};
  if (typeof gameId !== 'string' || !gameId.trim() || gameId.length > 120) {
    res.status(400).json({ error: 'Valid gameId is required' });
    return;
  }
  const db = await getDb();
  if (favorite) {
    db.run(
      'INSERT OR REPLACE INTO game_favorites (game_id, created_at) VALUES (?, ?)',
      [gameId.trim(), Date.now()]
    );
  } else {
    db.run('DELETE FROM game_favorites WHERE game_id = ?', [gameId.trim()]);
  }
  persistDb();
  res.json({ ok: true, gameId: gameId.trim(), favorite: Boolean(favorite) });
});

app.post('/api/games/progress', async (req, res) => {
  const { gameId, gameTitle, category, score, level, savedState, logHistory } = req.body ?? {};
  if (typeof gameId !== 'string' || !gameId.trim() || gameId.length > 120) {
    res.status(400).json({ error: 'Valid gameId is required' });
    return;
  }
  const numericScore = Math.max(0, Math.floor(Number(score) || 0));
  const numericLevel = Math.max(1, Math.floor(Number(level) || 1));
  const stateJson = typeof savedState === 'string' && savedState.length <= 20000 ? savedState : null;
  const now = Date.now();

  const db = await getDb();
  const existing = queryOne<{ best_score: number; play_count: number; saved_state: string | null }>(
    db,
    'SELECT best_score, play_count, saved_state FROM game_progress WHERE game_id = ?',
    [gameId.trim()]
  );

  const bestScore = existing ? Math.max(existing.best_score, numericScore) : numericScore;
  const playCount = existing ? existing.play_count + (logHistory ? 1 : 0) : 1;
  const nextSavedState = stateJson !== null ? stateJson : existing?.saved_state ?? null;

  db.run(
    `INSERT OR REPLACE INTO game_progress
      (game_id, best_score, last_score, level, play_count, saved_state, last_played_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [gameId.trim(), bestScore, numericScore, numericLevel, playCount, nextSavedState, now]
  );

  if (logHistory) {
    db.run(
      `INSERT INTO game_history (id, game_id, game_title, category, score, played_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        gameId.trim(),
        String(gameTitle || gameId).slice(0, 120),
        String(category || 'Arcade Games').slice(0, 60),
        numericScore,
        now,
      ]
    );
  }
  persistDb();
  res.json({ ok: true, bestScore, lastScore: numericScore, level: numericLevel, playCount });
});

// Add / Import HTML5 Game (via file upload OR pasted HTML code)
app.post('/api/games/import', upload.single('file'), async (req, res) => {
  const tmpFile = req.file?.path;
  try {
    const title = String(req.body?.title || '').trim().slice(0, 100);
    const category = String(req.body?.category || 'Arcade Games').trim().slice(0, 60);
    const description = String(req.body?.description || 'Custom imported offline HTML5 game.').trim().slice(0, 400);
    const accent = /^#[0-9a-fA-F]{6}$/.test(String(req.body?.accent || '')) ? String(req.body.accent) : '#E11D48';
    const pastedCode = typeof req.body?.htmlCode === 'string' ? req.body.htmlCode : '';

    if (!title) {
      unlinkQuiet(tmpFile);
      res.status(400).json({ error: 'Game title is required.' });
      return;
    }

    const id = `custom-${crypto.randomUUID().slice(0, 12)}`;
    const destName = `${id}.html`;
    const destPath = safeResolveWithin(STORAGE_DIRS.imported_games, destName);
    let sizeBytes = 0;

    if (req.file && tmpFile) {
      const ext = sanitizeFileExt(req.file.originalname, GAME_EXTS, '');
      if (!ext) {
        unlinkQuiet(tmpFile);
        res.status(400).json({ error: 'Only .html or .htm game files are supported.' });
        return;
      }
      const space = hasDiskSpaceFor(req.file.size);
      if (!space.ok) {
        unlinkQuiet(tmpFile);
        res.status(507).json({ error: 'Insufficient local disk space to import this game.' });
        return;
      }
      moveUploadedFile(tmpFile, destPath);
      sizeBytes = req.file.size;
    } else if (pastedCode.trim()) {
      const buf = Buffer.from(pastedCode, 'utf8');
      if (buf.length > 5 * 1024 * 1024) {
        res.status(400).json({ error: 'Game HTML code exceeds 5 MB limit.' });
        return;
      }
      const space = hasDiskSpaceFor(buf.length);
      if (!space.ok) {
        res.status(507).json({ error: 'Insufficient local disk space to save this game.' });
        return;
      }
      fs.writeFileSync(destPath, buf);
      sizeBytes = buf.length;
    } else {
      res.status(400).json({ error: 'Upload an HTML5 game file or paste HTML game code.' });
      return;
    }

    const now = Date.now();
    const db = await getDb();
    db.run(
      `INSERT INTO imported_games (id, title, category, description, file_name, size_bytes, accent, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, title, category, description, destName, sizeBytes, accent, now, now]
    );
    persistDb();

    res.status(201).json({
      id,
      title,
      category,
      description,
      file_name: destName,
      size_bytes: sizeBytes,
      accent,
      created_at: now,
      updated_at: now,
      playUrl: `/api/media/game/${encodeURIComponent(id)}?token=${encodeURIComponent(signMediaToken('game', id))}`,
    });
  } catch (err) {
    unlinkQuiet(tmpFile);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to import game.' });
  }
});

app.patch('/api/games/import/:id', async (req, res) => {
  const id = String(req.params.id);
  const db = await getDb();
  const existing = queryOne<{ id: string; title: string; category: string; description: string }>(
    db,
    'SELECT id, title, category, description FROM imported_games WHERE id = ?',
    [id]
  );
  if (!existing) {
    res.status(404).json({ error: 'Imported game not found.' });
    return;
  }
  const title = typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 100) : existing.title;
  const category = typeof req.body?.category === 'string' && req.body.category.trim() ? req.body.category.trim().slice(0, 60) : existing.category;
  const description = typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 400) : existing.description;

  db.run(
    'UPDATE imported_games SET title = ?, category = ?, description = ?, updated_at = ? WHERE id = ?',
    [title, category, description, Date.now(), id]
  );
  persistDb();
  res.json({ ok: true, id, title, category, description });
});

app.delete('/api/games/import/:id', async (req, res) => {
  const id = String(req.params.id);
  const db = await getDb();
  const row = queryOne<{ file_name: string }>(
    db,
    'SELECT file_name FROM imported_games WHERE id = ?',
    [id]
  );
  if (!row) {
    res.status(404).json({ error: 'Imported game not found.' });
    return;
  }
  try {
    const filePath = safeResolveWithin(STORAGE_DIRS.imported_games, row.file_name);
    unlinkQuiet(filePath);
  } catch {
    // Continue DB cleanup
  }
  db.run('DELETE FROM imported_games WHERE id = ?', [id]);
  db.run('DELETE FROM game_favorites WHERE game_id = ?', [id]);
  db.run('DELETE FROM game_progress WHERE game_id = ?', [id]);
  persistDb();
  res.json({ ok: true });
});

// ---------- Code Studio Runtimes & Projects ----------
app.get('/api/code/runtimes', (_req, res) => {
  res.json({ runtimes: getAvailableRuntimes() });
});

app.post('/api/code/run', async (req, res) => {
  const { language, code } = req.body ?? {};
  if (typeof language !== 'string' || typeof code !== 'string') {
    res.status(400).json({ error: 'language and code are required' });
    return;
  }
  const result = await executeLocalCode(language, code);
  res.json(result);
});

app.get('/api/code/projects', async (_req, res) => {
  const db = await getDb();
  const projects = queryAll(db, 'SELECT * FROM code_projects ORDER BY updated_at DESC');
  res.json({ projects });
});

app.post('/api/code/projects', async (req, res) => {
  const { id, title, language, code, description } = req.body ?? {};
  const cleanTitle = String(title || '').trim().slice(0, 120);
  const cleanLang = String(language || 'html').trim().slice(0, 30);
  const cleanCode = String(code ?? '');
  if (!cleanTitle) {
    res.status(400).json({ error: 'Project title is required.' });
    return;
  }
  if (cleanCode.length > 1024 * 1024) {
    res.status(400).json({ error: 'Code exceeds 1 MB limit.' });
    return;
  }
  const sizeBytes = Buffer.byteLength(cleanCode, 'utf8');
  const projectId = typeof id === 'string' && id.trim() ? id.trim().slice(0, 64) : `proj-${crypto.randomUUID().slice(0, 12)}`;
  const now = Date.now();

  const filePath = safeResolveWithin(STORAGE_DIRS.code_projects, `${projectId}.json`);
  fs.writeFileSync(
    filePath,
    JSON.stringify({ id: projectId, title: cleanTitle, language: cleanLang, code: cleanCode, description: String(description || ''), updatedAt: now }, null, 2),
    'utf8'
  );

  const db = await getDb();
  const existing = queryOne<{ created_at: number }>(
    db,
    'SELECT created_at FROM code_projects WHERE id = ?',
    [projectId]
  );
  const createdAt = existing ? existing.created_at : now;
  db.run(
    `INSERT OR REPLACE INTO code_projects (id, title, language, code, description, size_bytes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [projectId, cleanTitle, cleanLang, cleanCode, String(description || '').slice(0, 300), sizeBytes, createdAt, now]
  );
  persistDb();
  res.json({
    id: projectId,
    title: cleanTitle,
    language: cleanLang,
    code: cleanCode,
    description: String(description || '').slice(0, 300),
    size_bytes: sizeBytes,
    created_at: createdAt,
    updated_at: now,
  });
});

app.delete('/api/code/projects/:id', async (req, res) => {
  const id = String(req.params.id);
  try {
    unlinkQuiet(safeResolveWithin(STORAGE_DIRS.code_projects, `${id}.json`));
  } catch {
    // Ignore
  }
  const db = await getDb();
  db.run('DELETE FROM code_projects WHERE id = ?', [id]);
  persistDb();
  res.json({ ok: true });
});

// ---------- Videos ----------
app.get('/api/videos', async (_req, res) => {
  const db = await getDb();
  const rows = queryAll<{
    id: string;
    title: string;
    filename: string;
    stored_name: string;
    mime_type: string;
    size_bytes: number;
    duration_sec: number;
    last_position_sec: number;
    folder: string;
    playlist: string;
    favorite: number;
    thumbnail_data: string | null;
    created_at: number;
    last_watched_at: number | null;
  }>(db, 'SELECT * FROM videos ORDER BY created_at DESC');

  res.json({
    videos: rows.map((v) => ({
      ...v,
      favorite: Boolean(v.favorite),
      streamUrl: `/api/media/video/${encodeURIComponent(v.id)}?token=${encodeURIComponent(signMediaToken('video', v.id))}`,
    })),
  });
});

app.post('/api/videos/upload', upload.single('file'), async (req, res) => {
  const tmpFile = req.file?.path;
  try {
    if (!req.file || !tmpFile) {
      res.status(400).json({ error: 'No video file uploaded.' });
      return;
    }
    const ext = sanitizeFileExt(req.file.originalname, VIDEO_EXTS, '');
    if (!ext) {
      unlinkQuiet(tmpFile);
      res.status(400).json({ error: 'Unsupported video format. Use MP4, WebM, MOV, MKV, or M4V.' });
      return;
    }
    const space = hasDiskSpaceFor(req.file.size);
    if (!space.ok) {
      unlinkQuiet(tmpFile);
      res.status(507).json({ error: 'Insufficient local disk space to store this video.' });
      return;
    }

    const id = `vid-${crypto.randomUUID().slice(0, 12)}`;
    const storedName = `${id}${ext}`;
    const destPath = safeResolveWithin(STORAGE_DIRS.videos, storedName);
    moveUploadedFile(tmpFile, destPath);

    // Ensure MP4 moov atom is placed at the start of the file for instant browser playback
    const fastSize = ensureMp4Faststart(destPath, ext);
    const finalSize = fastSize ?? req.file.size;

    const title = String(req.body?.title || path.basename(req.file.originalname, ext)).trim().slice(0, 140);
    const folder = String(req.body?.folder || 'General').trim().slice(0, 60);
    const playlist = String(req.body?.playlist || '').trim().slice(0, 60);
    const rawDur = Math.max(0, Number(req.body?.durationSec) || 0);
    const durationSec = rawDur > 0 ? rawDur : probeDurationSec(destPath);
    const thumb = typeof req.body?.thumbnailData === 'string' && req.body.thumbnailData.startsWith('data:image/')
      ? req.body.thumbnailData.slice(0, 250000)
      : null;
    const now = Date.now();
    const mime = resolveMediaMime(ext, req.file.mimetype, VIDEO_MIME_BY_EXT, 'video/mp4');

    const db = await getDb();
    db.run(
      `INSERT INTO videos
        (id, title, filename, stored_name, mime_type, size_bytes, duration_sec, last_position_sec, folder, playlist, favorite, thumbnail_data, created_at, last_watched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, ?, ?, NULL)`,
      [id, title, req.file.originalname, storedName, mime, finalSize, durationSec, folder, playlist, thumb, now]
    );
    persistDb();

    res.status(201).json({
      id,
      title,
      filename: req.file.originalname,
      mime_type: mime,
      size_bytes: finalSize,
      duration_sec: durationSec,
      last_position_sec: 0,
      folder,
      playlist,
      favorite: false,
      thumbnail_data: thumb,
      created_at: now,
      last_watched_at: null,
      streamUrl: `/api/media/video/${encodeURIComponent(id)}?token=${encodeURIComponent(signMediaToken('video', id))}`,
    });
  } catch (err) {
    unlinkQuiet(tmpFile);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Video upload failed.' });
  }
});

app.patch('/api/videos/:id', async (req, res) => {
  const id = String(req.params.id);
  const db = await getDb();
  const existing = queryOne<{
    title: string;
    folder: string;
    playlist: string;
    favorite: number;
    last_position_sec: number;
    duration_sec: number;
    last_watched_at: number | null;
  }>(db, 'SELECT title, folder, playlist, favorite, last_position_sec, duration_sec, last_watched_at FROM videos WHERE id = ?', [id]);
  if (!existing) {
    res.status(404).json({ error: 'Video not found.' });
    return;
  }
  const title = typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 140) : existing.title;
  const folder = typeof req.body?.folder === 'string' ? req.body.folder.trim().slice(0, 60) || 'General' : existing.folder;
  const playlist = typeof req.body?.playlist === 'string' ? req.body.playlist.trim().slice(0, 60) : existing.playlist;
  const favorite = typeof req.body?.favorite === 'boolean' ? (req.body.favorite ? 1 : 0) : existing.favorite;
  const lastPos = typeof req.body?.lastPositionSec === 'number' && Number.isFinite(req.body.lastPositionSec)
    ? Math.max(0, req.body.lastPositionSec)
    : existing.last_position_sec;
  const dur = typeof req.body?.durationSec === 'number' && Number.isFinite(req.body.durationSec) && req.body.durationSec > 0
    ? req.body.durationSec
    : existing.duration_sec;
  const watchedAt = typeof req.body?.lastPositionSec === 'number' ? Date.now() : existing.last_watched_at;

  db.run(
    `UPDATE videos SET title = ?, folder = ?, playlist = ?, favorite = ?, last_position_sec = ?, duration_sec = ?, last_watched_at = ? WHERE id = ?`,
    [title, folder, playlist, favorite, lastPos, dur, watchedAt, id]
  );
  persistDb();
  res.json({ ok: true });
});

app.post('/api/videos/:id/repair', async (req, res) => {
  const id = String(req.params.id);
  const db = await getDb();
  const row = queryOne<{
    id: string;
    title: string;
    filename: string;
    stored_name: string;
    mime_type: string;
    size_bytes: number;
    duration_sec: number;
    last_position_sec: number;
    folder: string;
    playlist: string;
    favorite: number;
    thumbnail_data: string | null;
    created_at: number;
    last_watched_at: number | null;
  }>(db, 'SELECT * FROM videos WHERE id = ?', [id]);
  if (!row) {
    res.status(404).json({ error: 'Video not found.' });
    return;
  }
  const srcPath = safeResolveWithin(STORAGE_DIRS.videos, row.stored_name);
  if (!fs.existsSync(srcPath)) {
    res.status(404).json({ error: 'Video file missing from storage.' });
    return;
  }

  const ext = path.extname(row.stored_name).toLowerCase();
  const info = probeVideoInfo(srcPath);
  const isBrowserH264 =
    info.videoCodec === 'h264' &&
    (!info.pixFmt || info.pixFmt === 'yuv420p') &&
    (!info.audioCodec || info.audioCodec === 'aac' || info.audioCodec === 'mp3');

  const newStoredName = `${id}.mp4`;
  const destPath = safeResolveWithin(STORAGE_DIRS.videos, newStoredName);
  const tmpOut = `${destPath}.${process.pid}.${Date.now()}.repair.mp4`;

  try {
    if (isBrowserH264) {
      execFileSync(
        'ffmpeg',
        ['-y', '-v', 'error', '-i', srcPath, '-map', '0:v:0', '-map', '0:a:0?', '-c', 'copy', '-movflags', '+faststart', tmpOut],
        { timeout: 120000 }
      );
    } else {
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-v',
          'error',
          '-i',
          srcPath,
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '23',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-movflags',
          '+faststart',
          tmpOut,
        ],
        { timeout: 600000 }
      );
    }

    if (!fs.existsSync(tmpOut) || fs.statSync(tmpOut).size === 0) {
      unlinkQuiet(tmpOut);
      res.status(500).json({ error: 'Video repair produced an empty file.' });
      return;
    }

    moveUploadedFile(tmpOut, destPath);
    if (destPath !== srcPath && ext !== '.mp4') {
      unlinkQuiet(srcPath);
    }

    const newSize = fs.statSync(destPath).size;
    const newDuration = probeDurationSec(destPath) || info.durationSec || row.duration_sec;

    db.run(
      'UPDATE videos SET stored_name = ?, mime_type = ?, size_bytes = ?, duration_sec = ? WHERE id = ?',
      [newStoredName, 'video/mp4', newSize, newDuration, id]
    );
    persistDb();

    res.json({
      ...row,
      stored_name: newStoredName,
      mime_type: 'video/mp4',
      size_bytes: newSize,
      duration_sec: newDuration,
      favorite: Boolean(row.favorite),
      repairedMode: isBrowserH264 ? 'faststart' : 'transcoded',
      streamUrl: `/api/media/video/${encodeURIComponent(id)}?token=${encodeURIComponent(signMediaToken('video', id))}`,
    });
  } catch (err) {
    unlinkQuiet(tmpOut);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to repair video.' });
  }
});

app.delete('/api/videos/:id', async (req, res) => {
  const id = String(req.params.id);
  const db = await getDb();
  const row = queryOne<{ stored_name: string }>(db, 'SELECT stored_name FROM videos WHERE id = ?', [id]);
  if (!row) {
    res.status(404).json({ error: 'Video not found.' });
    return;
  }
  try {
    unlinkQuiet(safeResolveWithin(STORAGE_DIRS.videos, row.stored_name));
  } catch {
    // Ignore
  }
  db.run('DELETE FROM videos WHERE id = ?', [id]);
  persistDb();
  res.json({ ok: true });
});

// ---------- Music ----------
app.get('/api/music', async (_req, res) => {
  const db = await getDb();
  const rows = queryAll<{
    id: string;
    title: string;
    artist: string;
    album: string;
    filename: string;
    stored_name: string;
    mime_type: string;
    size_bytes: number;
    duration_sec: number;
    last_position_sec: number;
    playlist: string;
    favorite: number;
    cover_data: string | null;
    play_count: number;
    created_at: number;
    last_played_at: number | null;
  }>(db, 'SELECT * FROM music_tracks ORDER BY created_at DESC');

  res.json({
    tracks: rows.map((t) => ({
      ...t,
      favorite: Boolean(t.favorite),
      streamUrl: `/api/media/music/${encodeURIComponent(t.id)}?token=${encodeURIComponent(signMediaToken('music', t.id))}`,
    })),
  });
});

app.post('/api/music/upload', upload.single('file'), async (req, res) => {
  const tmpFile = req.file?.path;
  try {
    if (!req.file || !tmpFile) {
      res.status(400).json({ error: 'No audio file uploaded.' });
      return;
    }
    const ext = sanitizeFileExt(req.file.originalname, MUSIC_EXTS, '');
    if (!ext) {
      unlinkQuiet(tmpFile);
      res.status(400).json({ error: 'Unsupported audio format. Use MP3, WAV, OGG, M4A, FLAC, or AAC.' });
      return;
    }
    const space = hasDiskSpaceFor(req.file.size);
    if (!space.ok) {
      unlinkQuiet(tmpFile);
      res.status(507).json({ error: 'Insufficient local disk space to store this audio file.' });
      return;
    }

    const id = `trk-${crypto.randomUUID().slice(0, 12)}`;
    const storedName = `${id}${ext}`;
    const destPath = safeResolveWithin(STORAGE_DIRS.music, storedName);
    moveUploadedFile(tmpFile, destPath);

    const title = String(req.body?.title || path.basename(req.file.originalname, ext)).trim().slice(0, 140);
    const artist = String(req.body?.artist || 'Unknown Artist').trim().slice(0, 100);
    const album = String(req.body?.album || 'Personal Library').trim().slice(0, 100);
    const playlist = String(req.body?.playlist || '').trim().slice(0, 60);
    const durationSec = Math.max(0, Number(req.body?.durationSec) || 0);
    const cover = typeof req.body?.coverData === 'string' && req.body.coverData.startsWith('data:image/')
      ? req.body.coverData.slice(0, 250000)
      : null;
    const now = Date.now();
    const mime = resolveMediaMime(ext, req.file.mimetype, MUSIC_MIME_BY_EXT, 'audio/mpeg');

    const db = await getDb();
    db.run(
      `INSERT INTO music_tracks
        (id, title, artist, album, filename, stored_name, mime_type, size_bytes, duration_sec, last_position_sec, playlist, favorite, cover_data, play_count, created_at, last_played_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, 0, ?, NULL)`,
      [id, title, artist, album, req.file.originalname, storedName, mime, req.file.size, durationSec, playlist, cover, now]
    );
    persistDb();

    res.status(201).json({
      id,
      title,
      artist,
      album,
      filename: req.file.originalname,
      mime_type: mime,
      size_bytes: req.file.size,
      duration_sec: durationSec,
      last_position_sec: 0,
      playlist,
      favorite: false,
      cover_data: cover,
      play_count: 0,
      created_at: now,
      last_played_at: null,
      streamUrl: `/api/media/music/${encodeURIComponent(id)}?token=${encodeURIComponent(signMediaToken('music', id))}`,
    });
  } catch (err) {
    unlinkQuiet(tmpFile);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Audio upload failed.' });
  }
});

app.patch('/api/music/:id', async (req, res) => {
  const id = String(req.params.id);
  const db = await getDb();
  const existing = queryOne<{
    title: string;
    artist: string;
    album: string;
    playlist: string;
    favorite: number;
    last_position_sec: number;
    duration_sec: number;
    play_count: number;
    last_played_at: number | null;
  }>(db, 'SELECT title, artist, album, playlist, favorite, last_position_sec, duration_sec, play_count, last_played_at FROM music_tracks WHERE id = ?', [id]);
  if (!existing) {
    res.status(404).json({ error: 'Track not found.' });
    return;
  }
  const title = typeof req.body?.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 140) : existing.title;
  const artist = typeof req.body?.artist === 'string' ? req.body.artist.trim().slice(0, 100) || 'Unknown Artist' : existing.artist;
  const album = typeof req.body?.album === 'string' ? req.body.album.trim().slice(0, 100) || 'Personal Library' : existing.album;
  const playlist = typeof req.body?.playlist === 'string' ? req.body.playlist.trim().slice(0, 60) : existing.playlist;
  const favorite = typeof req.body?.favorite === 'boolean' ? (req.body.favorite ? 1 : 0) : existing.favorite;
  const lastPos = typeof req.body?.lastPositionSec === 'number' && Number.isFinite(req.body.lastPositionSec)
    ? Math.max(0, req.body.lastPositionSec)
    : existing.last_position_sec;
  const dur = typeof req.body?.durationSec === 'number' && Number.isFinite(req.body.durationSec) && req.body.durationSec > 0
    ? req.body.durationSec
    : existing.duration_sec;
  const playCount = req.body?.incrementPlay ? existing.play_count + 1 : existing.play_count;
  const lastPlayedAt = req.body?.incrementPlay || typeof req.body?.lastPositionSec === 'number' ? Date.now() : existing.last_played_at;

  db.run(
    `UPDATE music_tracks SET title = ?, artist = ?, album = ?, playlist = ?, favorite = ?, last_position_sec = ?, duration_sec = ?, play_count = ?, last_played_at = ? WHERE id = ?`,
    [title, artist, album, playlist, favorite, lastPos, dur, playCount, lastPlayedAt, id]
  );
  persistDb();
  res.json({ ok: true });
});

app.delete('/api/music/:id', async (req, res) => {
  const id = String(req.params.id);
  const db = await getDb();
  const row = queryOne<{ stored_name: string }>(db, 'SELECT stored_name FROM music_tracks WHERE id = ?', [id]);
  if (!row) {
    res.status(404).json({ error: 'Track not found.' });
    return;
  }
  try {
    unlinkQuiet(safeResolveWithin(STORAGE_DIRS.music, row.stored_name));
  } catch {
    // Ignore
  }
  db.run('DELETE FROM music_tracks WHERE id = ?', [id]);
  persistDb();
  res.json({ ok: true });
});

// ---------- Playlists ----------
app.get('/api/playlists', async (_req, res) => {
  const db = await getDb();
  const playlists = queryAll(db, 'SELECT * FROM playlists ORDER BY created_at DESC');
  res.json({ playlists });
});

app.post('/api/playlists', async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 60);
  const mediaType = req.body?.mediaType === 'music' ? 'music' : 'video';
  if (!name) {
    res.status(400).json({ error: 'Playlist name is required.' });
    return;
  }
  const id = `pl-${crypto.randomUUID().slice(0, 10)}`;
  const now = Date.now();
  const db = await getDb();
  db.run(
    'INSERT INTO playlists (id, name, media_type, created_at) VALUES (?, ?, ?, ?)',
    [id, name, mediaType, now]
  );
  persistDb();
  res.status(201).json({ id, name, media_type: mediaType, created_at: now });
});

app.delete('/api/playlists/:id', async (req, res) => {
  const id = String(req.params.id);
  const db = await getDb();
  db.run('DELETE FROM playlists WHERE id = ?', [id]);
  persistDb();
  res.json({ ok: true });
});

// ---------- Settings ----------
app.get('/api/settings', async (_req, res) => {
  const db = await getDb();
  const rows = queryAll<{ key: string; value: string }>(db, 'SELECT key, value FROM app_settings');
  const settings: Record<string, string> = {};
  for (const row of rows) settings[row.key] = row.value;
  res.json({ settings });
});

app.put('/api/settings', async (req, res) => {
  const entries = req.body?.settings;
  if (!entries || typeof entries !== 'object') {
    res.status(400).json({ error: 'Settings object required.' });
    return;
  }
  const db = await getDb();
  for (const [k, v] of Object.entries(entries)) {
    if (k.length > 60) continue;
    db.run('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', [k, String(v).slice(0, 500)]);
  }
  persistDb();
  const settingsPath = safeResolveWithin(STORAGE_DIRS.settings, 'preferences.json');
  fs.writeFileSync(settingsPath, JSON.stringify(entries, null, 2), 'utf8');
  res.json({ ok: true });
});

// ---------- Emergency Delete All ----------
app.post('/api/emergency-delete', async (req, res) => {
  const { password, confirmationText } = req.body ?? {};
  if (confirmationText !== 'DELETE ALL') {
    res.status(400).json({ error: 'You must type DELETE ALL to confirm.' });
    return;
  }
  const username = (req as Request & { hubUser?: string }).hubUser || 'Lenovo';
  if (!verifyCredentials(username, String(password || ''))) {
    res.status(403).json({ error: 'Incorrect password. Deletion aborted.' });
    return;
  }

  try {
    const wipeResult = wipeManagedStorageFiles();
    await wipeAndReinitDb();
    // Keep current user signed in or require fresh sign-in? Revoking all sessions is safest after emergency wipe.
    revokeAllSessions();
    res.json({
      ok: true,
      deletedFiles: wipeResult.deletedFiles,
      freedBytes: wipeResult.freedBytes,
      message: 'All application-managed files, databases, and personal library records have been permanently deleted.',
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Emergency deletion failed.',
    });
  }
});

// ---------- Chunked Large-File Uploads (Bypasses Proxy 32-50 MB 413 Limits) ----------
const UPLOAD_CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB per chunk
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB single-file limit
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type UploadKind = 'video' | 'music' | 'game';

interface ChunkUploadMeta {
  uploadId: string;
  kind: UploadKind;
  originalName: string;
  ext: string;
  mimeType: string;
  sizeBytes: number;
  chunkSize: number;
  totalChunks: number;
  createdAt: number;
  extra: Record<string, unknown>;
}

function getUploadDir(uploadId: string): string | null {
  if (!UUID_RE.test(uploadId)) return null;
  try {
    return safeResolveWithin(STORAGE_DIRS.tmp, uploadId);
  } catch {
    return null;
  }
}

function readUploadMeta(uploadDir: string): ChunkUploadMeta | null {
  const metaPath = path.join(uploadDir, 'meta.json');
  if (!fs.existsSync(metaPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(metaPath, 'utf8')) as ChunkUploadMeta;
  } catch {
    return null;
  }
}

function removeDirQuiet(dirPath: string | null | undefined): void {
  if (!dirPath) return;
  try {
    if (fs.existsSync(dirPath)) fs.rmSync(dirPath, { recursive: true, force: true });
  } catch {
    // Ignore
  }
}

function chunkFilePath(uploadDir: string, index: number): string {
  return path.join(uploadDir, `chunk-${String(index).padStart(6, '0')}.part`);
}

function appendFileStream(srcPath: string, destStream: fs.WriteStream): Promise<void> {
  return new Promise((resolve, reject) => {
    const rs = fs.createReadStream(srcPath);
    rs.on('error', reject);
    rs.on('end', resolve);
    rs.pipe(destStream, { end: false });
  });
}

app.post('/api/uploads/init', (req, res) => {
  const { kind, filename, sizeBytes, mimeType, meta } = req.body ?? {};
  if (kind !== 'video' && kind !== 'music' && kind !== 'game') {
    res.status(400).json({ error: 'Invalid upload kind.' });
    return;
  }
  const originalName = String(filename || '').trim().slice(0, 200);
  if (!originalName) {
    res.status(400).json({ error: 'Filename is required.' });
    return;
  }
  const allowedExts = kind === 'video' ? VIDEO_EXTS : kind === 'music' ? MUSIC_EXTS : GAME_EXTS;
  const ext = sanitizeFileExt(originalName, allowedExts, '');
  if (!ext) {
    const msg =
      kind === 'video'
        ? 'Unsupported video format. Use MP4, WebM, MOV, MKV, M4V, or OGG.'
        : kind === 'music'
        ? 'Unsupported audio format. Use MP3, WAV, OGG, M4A, FLAC, or AAC.'
        : 'Only .html or .htm game files are supported.';
    res.status(400).json({ error: msg });
    return;
  }
  const totalBytes = Number(sizeBytes);
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
    res.status(400).json({ error: 'File appears to be empty or invalid.' });
    return;
  }
  if (totalBytes > MAX_UPLOAD_BYTES) {
    res.status(413).json({ error: 'File exceeds the 10 GB single-file upload limit.' });
    return;
  }
  const space = hasDiskSpaceFor(totalBytes);
  if (!space.ok) {
    res.status(507).json({ error: 'Insufficient local disk space to store this file.' });
    return;
  }

  const uploadId = crypto.randomUUID();
  const uploadDir = getUploadDir(uploadId);
  if (!uploadDir) {
    res.status(500).json({ error: 'Could not initialize upload workspace.' });
    return;
  }
  fs.mkdirSync(uploadDir, { recursive: true });
  const totalChunks = Math.ceil(totalBytes / UPLOAD_CHUNK_SIZE);
  const resolvedMime =
    kind === 'video'
      ? resolveMediaMime(ext, typeof mimeType === 'string' ? mimeType : undefined, VIDEO_MIME_BY_EXT, 'video/mp4')
      : kind === 'music'
      ? resolveMediaMime(ext, typeof mimeType === 'string' ? mimeType : undefined, MUSIC_MIME_BY_EXT, 'audio/mpeg')
      : 'text/html; charset=utf-8';

  const metaRecord: ChunkUploadMeta = {
    uploadId,
    kind,
    originalName,
    ext,
    mimeType: resolvedMime,
    sizeBytes: totalBytes,
    chunkSize: UPLOAD_CHUNK_SIZE,
    totalChunks,
    createdAt: Date.now(),
    extra: meta && typeof meta === 'object' ? (meta as Record<string, unknown>) : {},
  };
  fs.writeFileSync(path.join(uploadDir, 'meta.json'), JSON.stringify(metaRecord), 'utf8');
  res.status(201).json({ uploadId, chunkSize: UPLOAD_CHUNK_SIZE, totalChunks });
});

app.post(
  '/api/uploads/chunk',
  express.raw({ type: 'application/octet-stream', limit: '8mb' }),
  (req, res) => {
    const uploadId = typeof req.query.uploadId === 'string' ? req.query.uploadId : '';
    const index = Number(req.query.index);
    const uploadDir = getUploadDir(uploadId);
    if (!uploadDir) {
      res.status(400).json({ error: 'Invalid uploadId.' });
      return;
    }
    const meta = readUploadMeta(uploadDir);
    if (!meta) {
      res.status(404).json({ error: 'Upload session not found or expired.' });
      return;
    }
    if (!Number.isInteger(index) || index < 0 || index >= meta.totalChunks) {
      res.status(400).json({ error: 'Invalid chunk index.' });
      return;
    }
    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0 || body.length > meta.chunkSize) {
      res.status(400).json({ error: 'Invalid chunk payload size.' });
      return;
    }
    const partPath = chunkFilePath(uploadDir, index);
    fs.writeFileSync(partPath, body);
    res.json({ ok: true, index, receivedBytes: body.length });
  }
);

app.post('/api/uploads/complete', async (req, res) => {
  const uploadId = typeof req.body?.uploadId === 'string' ? req.body.uploadId : '';
  const uploadDir = getUploadDir(uploadId);
  if (!uploadDir) {
    res.status(400).json({ error: 'Invalid uploadId.' });
    return;
  }
  const meta = readUploadMeta(uploadDir);
  if (!meta) {
    res.status(404).json({ error: 'Upload session not found or expired.' });
    return;
  }

  let destPath: string | null = null;
  try {
    // Verify all chunks exist and total bytes match exactly
    let receivedTotal = 0;
    const chunkPaths: string[] = [];
    for (let i = 0; i < meta.totalChunks; i++) {
      const cp = chunkFilePath(uploadDir, i);
      if (!fs.existsSync(cp)) {
        res.status(400).json({ error: `Upload incomplete: missing chunk ${i + 1} of ${meta.totalChunks}.` });
        return;
      }
      receivedTotal += fs.statSync(cp).size;
      chunkPaths.push(cp);
    }
    if (receivedTotal !== meta.sizeBytes) {
      res.status(400).json({ error: 'Upload size mismatch. Please try uploading again.' });
      return;
    }

    const now = Date.now();
    const db = await getDb();
    let id = '';
    let storedName = '';
    if (meta.kind === 'video') {
      id = `vid-${crypto.randomUUID().slice(0, 12)}`;
      storedName = `${id}${meta.ext}`;
      destPath = safeResolveWithin(STORAGE_DIRS.videos, storedName);
    } else if (meta.kind === 'music') {
      id = `trk-${crypto.randomUUID().slice(0, 12)}`;
      storedName = `${id}${meta.ext}`;
      destPath = safeResolveWithin(STORAGE_DIRS.music, storedName);
    } else {
      id = `custom-${crypto.randomUUID().slice(0, 12)}`;
      storedName = `${id}.html`;
      destPath = safeResolveWithin(STORAGE_DIRS.imported_games, storedName);
    }

    // Stream chunks sequentially to disk (low RAM) and remove each chunk as soon as appended
    await new Promise<void>((resolve, reject) => {
      const ws = fs.createWriteStream(destPath!);
      ws.on('error', reject);
      ws.on('finish', resolve);
      (async () => {
        try {
          for (const cp of chunkPaths) {
            await appendFileStream(cp, ws);
            unlinkQuiet(cp);
          }
          ws.end();
        } catch (err) {
          ws.destroy(err instanceof Error ? err : new Error('Failed to assemble file'));
        }
      })();
    });

    if (meta.kind === 'video') {
      const fastSize = ensureMp4Faststart(destPath, meta.ext);
      const finalSize = fastSize ?? meta.sizeBytes;
      const title = String(meta.extra.title || path.basename(meta.originalName, meta.ext)).trim().slice(0, 140);
      const folder = String(meta.extra.folder || 'General').trim().slice(0, 60);
      const playlist = String(meta.extra.playlist || '').trim().slice(0, 60);
      const rawDur = Math.max(0, Number(meta.extra.durationSec) || 0);
      const durationSec = rawDur > 0 ? rawDur : probeDurationSec(destPath);
      const thumb =
        typeof meta.extra.thumbnailData === 'string' && meta.extra.thumbnailData.startsWith('data:image/')
          ? meta.extra.thumbnailData.slice(0, 250000)
          : null;
      db.run(
        `INSERT INTO videos
          (id, title, filename, stored_name, mime_type, size_bytes, duration_sec, last_position_sec, folder, playlist, favorite, thumbnail_data, created_at, last_watched_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, ?, ?, NULL)`,
        [id, title, meta.originalName, storedName, meta.mimeType, finalSize, durationSec, folder, playlist, thumb, now]
      );
      persistDb();
      removeDirQuiet(uploadDir);
      res.status(201).json({
        id,
        title,
        filename: meta.originalName,
        mime_type: meta.mimeType,
        size_bytes: finalSize,
        duration_sec: durationSec,
        last_position_sec: 0,
        folder,
        playlist,
        favorite: false,
        thumbnail_data: thumb,
        created_at: now,
        last_watched_at: null,
        streamUrl: `/api/media/video/${encodeURIComponent(id)}?token=${encodeURIComponent(signMediaToken('video', id))}`,
      });
      return;
    }

    if (meta.kind === 'music') {
      const title = String(meta.extra.title || path.basename(meta.originalName, meta.ext)).trim().slice(0, 140);
      const artist = String(meta.extra.artist || 'Unknown Artist').trim().slice(0, 100);
      const album = String(meta.extra.album || 'Personal Library').trim().slice(0, 100);
      const playlist = String(meta.extra.playlist || '').trim().slice(0, 60);
      const durationSec = Math.max(0, Number(meta.extra.durationSec) || 0);
      const cover =
        typeof meta.extra.coverData === 'string' && meta.extra.coverData.startsWith('data:image/')
          ? meta.extra.coverData.slice(0, 250000)
          : null;
      db.run(
        `INSERT INTO music_tracks
          (id, title, artist, album, filename, stored_name, mime_type, size_bytes, duration_sec, last_position_sec, playlist, favorite, cover_data, play_count, created_at, last_played_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, 0, ?, NULL)`,
        [id, title, artist, album, meta.originalName, storedName, meta.mimeType, meta.sizeBytes, durationSec, playlist, cover, now]
      );
      persistDb();
      removeDirQuiet(uploadDir);
      res.status(201).json({
        id,
        title,
        artist,
        album,
        filename: meta.originalName,
        mime_type: meta.mimeType,
        size_bytes: meta.sizeBytes,
        duration_sec: durationSec,
        last_position_sec: 0,
        playlist,
        favorite: false,
        cover_data: cover,
        play_count: 0,
        created_at: now,
        last_played_at: null,
        streamUrl: `/api/media/music/${encodeURIComponent(id)}?token=${encodeURIComponent(signMediaToken('music', id))}`,
      });
      return;
    }

    // Imported HTML5 game
    const title = String(meta.extra.title || path.basename(meta.originalName, meta.ext)).trim().slice(0, 100);
    const category = String(meta.extra.category || 'Arcade Games').trim().slice(0, 60);
    const description = String(meta.extra.description || 'Custom imported offline HTML5 game.').trim().slice(0, 400);
    const accent = /^#[0-9a-fA-F]{6}$/.test(String(meta.extra.accent || '')) ? String(meta.extra.accent) : '#E11D48';
    db.run(
      `INSERT INTO imported_games (id, title, category, description, file_name, size_bytes, accent, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, title, category, description, storedName, meta.sizeBytes, accent, now, now]
    );
    persistDb();
    removeDirQuiet(uploadDir);
    res.status(201).json({
      id,
      title,
      category,
      description,
      file_name: storedName,
      size_bytes: meta.sizeBytes,
      accent,
      created_at: now,
      updated_at: now,
      playUrl: `/api/media/game/${encodeURIComponent(id)}?token=${encodeURIComponent(signMediaToken('game', id))}`,
    });
  } catch (err) {
    if (destPath) unlinkQuiet(destPath);
    removeDirQuiet(uploadDir);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to finalize upload.' });
  }
});

app.delete('/api/uploads/:uploadId', (req, res) => {
  const uploadDir = getUploadDir(String(req.params.uploadId || ''));
  removeDirQuiet(uploadDir);
  res.json({ ok: true });
});

// ---------- JSON Error Handler (Multer / Upload / API Safety) ----------
app.use((err: unknown, req: Request, res: Response, next: express.NextFunction) => {
  if (!req.path.startsWith('/api/')) {
    next(err);
    return;
  }
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'File exceeds the 10 GB single-file upload limit.' });
      return;
    }
    res.status(400).json({ error: `Upload error: ${err.message}` });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Unexpected server error.';
  res.status(500).json({ error: msg });
});

// ---------- Frontend Mounting ----------
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function probeDurationSec(filePath: string): number {
  try {
    const out = execFileSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
      { timeout: 3000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim();
    const val = Number(out);
    return Number.isFinite(val) && val > 0 ? val : 0;
  } catch {
    return 0;
  }
}

function detectHtmlGameTitle(filePath: string, fallback: string): string {
  try {
    const fd = fs.openSync(filePath, 'r');
    const stat = fs.statSync(filePath);
    const headLen = Math.min(stat.size, 32768);
    const headBuf = Buffer.alloc(headLen);
    fs.readSync(fd, headBuf, 0, headLen, 0);
    const head = headBuf.toString('utf8');
    const titleMatch = /<title[^>]*>([^<]{1,80})<\/title>/i.exec(head);
    if (titleMatch && titleMatch[1].trim()) {
      fs.closeSync(fd);
      return titleMatch[1].trim();
    }
    const tailLen = Math.min(stat.size, 65536);
    const tailBuf = Buffer.alloc(tailLen);
    fs.readSync(fd, tailBuf, 0, tailLen, Math.max(0, stat.size - tailLen));
    fs.closeSync(fd);
    const tail = tailBuf.toString('utf8');
    const prodMatch = /productName\s*:\s*["']([^"']{1,60})["']/.exec(tail);
    if (prodMatch && prodMatch[1].trim()) return prodMatch[1].trim();
  } catch {
    // Fallback cleanly
  }
  return fallback;
}

async function reconcileStorageWithDb(): Promise<void> {
  const db = await getDb();
  let changed = false;

  // 1. Imported games: remove broken 404 rows, register orphaned HTML files found on disk
  const existingGames = queryAll<{ id: string; file_name: string }>(db, 'SELECT id, file_name FROM imported_games');
  const gameFileSet = new Set<string>();
  for (const row of existingGames) {
    let full = '';
    try { full = safeResolveWithin(STORAGE_DIRS.imported_games, row.file_name); } catch { full = ''; }
    if (!full || !fs.existsSync(full)) {
      db.run('DELETE FROM imported_games WHERE id = ?', [row.id]);
      db.run('DELETE FROM game_favorites WHERE game_id = ?', [row.id]);
      db.run('DELETE FROM game_progress WHERE game_id = ?', [row.id]);
      changed = true;
    } else {
      gameFileSet.add(row.file_name);
    }
  }
  if (fs.existsSync(STORAGE_DIRS.imported_games)) {
    const files = fs.readdirSync(STORAGE_DIRS.imported_games).sort();
    let idx = 1;
    const palette = ['#E11D48', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6', '#EC4899'];
    for (const fileName of files) {
      const ext = sanitizeFileExt(fileName, GAME_EXTS, '');
      if (!ext || gameFileSet.has(fileName)) continue;
      const fullPath = safeResolveWithin(STORAGE_DIRS.imported_games, fileName);
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;
      const id = path.basename(fileName, ext);
      const fallbackTitle = `Imported Game ${idx}`;
      const title = detectHtmlGameTitle(fullPath, fallbackTitle);
      const createdAt = Math.floor(stat.mtimeMs || Date.now());
      db.run(
        `INSERT OR IGNORE INTO imported_games (id, title, category, description, file_name, size_bytes, accent, created_at, updated_at)
         VALUES (?, ?, 'Arcade Games', 'Saved offline HTML5 game restored from managed storage.', ?, ?, ?, ?, ?)`,
        [id, title, fileName, stat.size, palette[(idx - 1) % palette.length], createdAt, createdAt]
      );
      idx++;
      changed = true;
    }
  }

  // 2. Videos: remove missing rows, restore orphaned video files on disk
  const existingVideos = queryAll<{ id: string; stored_name: string }>(db, 'SELECT id, stored_name FROM videos');
  const videoFileSet = new Set<string>();
  for (const row of existingVideos) {
    let full = '';
    try { full = safeResolveWithin(STORAGE_DIRS.videos, row.stored_name); } catch { full = ''; }
    if (!full || !fs.existsSync(full)) {
      db.run('DELETE FROM videos WHERE id = ?', [row.id]);
      changed = true;
    } else {
      videoFileSet.add(row.stored_name);
      const ext = path.extname(row.stored_name).toLowerCase();
      const fastSize = ensureMp4Faststart(full, ext);
      if (fastSize !== null) {
        db.run('UPDATE videos SET size_bytes = ? WHERE id = ?', [fastSize, row.id]);
        changed = true;
      }
    }
  }
  if (fs.existsSync(STORAGE_DIRS.videos)) {
    const files = fs.readdirSync(STORAGE_DIRS.videos).sort();
    let idx = 1;
    for (const fileName of files) {
      const ext = sanitizeFileExt(fileName, VIDEO_EXTS, '');
      if (!ext || videoFileSet.has(fileName)) continue;
      const fullPath = safeResolveWithin(STORAGE_DIRS.videos, fileName);
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;
      const fastSize = ensureMp4Faststart(fullPath, ext);
      const finalSize = fastSize ?? stat.size;
      const id = path.basename(fileName, ext);
      const mime = resolveMediaMime(ext, undefined, VIDEO_MIME_BY_EXT, 'video/mp4');
      const durationSec = probeDurationSec(fullPath);
      const createdAt = Math.floor(stat.mtimeMs || Date.now());
      db.run(
        `INSERT OR IGNORE INTO videos
          (id, title, filename, stored_name, mime_type, size_bytes, duration_sec, last_position_sec, folder, playlist, favorite, thumbnail_data, created_at, last_watched_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'General', '', 0, NULL, ?, NULL)`,
        [id, `Saved Video ${idx}`, fileName, fileName, mime, finalSize, durationSec, createdAt]
      );
      idx++;
      changed = true;
    }
  }

  // 3. Music: remove missing rows, restore orphaned audio files on disk
  const existingMusic = queryAll<{ id: string; stored_name: string }>(db, 'SELECT id, stored_name FROM music_tracks');
  const musicFileSet = new Set<string>();
  for (const row of existingMusic) {
    let full = '';
    try { full = safeResolveWithin(STORAGE_DIRS.music, row.stored_name); } catch { full = ''; }
    if (!full || !fs.existsSync(full)) {
      db.run('DELETE FROM music_tracks WHERE id = ?', [row.id]);
      changed = true;
    } else {
      musicFileSet.add(row.stored_name);
    }
  }
  if (fs.existsSync(STORAGE_DIRS.music)) {
    const files = fs.readdirSync(STORAGE_DIRS.music).sort();
    let idx = 1;
    for (const fileName of files) {
      const ext = sanitizeFileExt(fileName, MUSIC_EXTS, '');
      if (!ext || musicFileSet.has(fileName)) continue;
      const fullPath = safeResolveWithin(STORAGE_DIRS.music, fileName);
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) continue;
      const id = path.basename(fileName, ext);
      const mime = resolveMediaMime(ext, undefined, MUSIC_MIME_BY_EXT, 'audio/mpeg');
      const durationSec = probeDurationSec(fullPath);
      const createdAt = Math.floor(stat.mtimeMs || Date.now());
      db.run(
        `INSERT OR IGNORE INTO music_tracks
          (id, title, artist, album, filename, stored_name, mime_type, size_bytes, duration_sec, last_position_sec, playlist, favorite, cover_data, play_count, created_at, last_played_at)
         VALUES (?, ?, 'Unknown Artist', 'Personal Library', ?, ?, ?, ?, ?, 0, '', 0, NULL, 0, ?, NULL)`,
        [id, `Saved Track ${idx}`, fileName, fileName, mime, stat.size, durationSec, createdAt]
      );
      idx++;
      changed = true;
    }
  }

  if (changed) {
    persistDb();
  }
}

async function start() {
  await getDb();
  await reconcileStorageWithDb();

  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lenovo Offline Entertainment Hub server running on http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
