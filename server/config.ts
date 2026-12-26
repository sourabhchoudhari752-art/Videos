import fs from 'node:fs';
import path from 'node:path';

function resolveStorageRoot(): string {
  const raw = process.env.HUB_STORAGE_DIR?.trim() || '';
  const looksLikeShellCmd = !raw || /^mkdir\s|[;"'$`&|<>]/.test(raw);
  if (looksLikeShellCmd) {
    return path.resolve(path.join(process.cwd(), 'hub_storage'));
  }
  return path.resolve(raw);
}

export const STORAGE_ROOT = resolveStorageRoot();

export const STORAGE_DIRS = {
  games: path.join(STORAGE_ROOT, 'games'),
  imported_games: path.join(STORAGE_ROOT, 'imported_games'),
  videos: path.join(STORAGE_ROOT, 'videos'),
  music: path.join(STORAGE_ROOT, 'music'),
  code_projects: path.join(STORAGE_ROOT, 'code_projects'),
  thumbnails: path.join(STORAGE_ROOT, 'thumbnails'),
  db: path.join(STORAGE_ROOT, 'db'),
  settings: path.join(STORAGE_ROOT, 'settings'),
  tmp: path.join(STORAGE_ROOT, 'tmp'),
} as const;

export type StorageBucketKey = Exclude<keyof typeof STORAGE_DIRS, 'tmp'>;

const rawTargetGb = Number(process.env.HUB_STORAGE_TARGET_GB || 100);
export const STORAGE_TARGET_GB = Number.isFinite(rawTargetGb) && rawTargetGb >= 100 ? rawTargetGb : 100;
export const STORAGE_TARGET_BYTES = STORAGE_TARGET_GB * 1024 * 1024 * 1024;

export function ensureStorageDirs(): void {
  fs.mkdirSync(STORAGE_ROOT, { recursive: true });
  for (const dir of Object.values(STORAGE_DIRS)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function safeResolveWithin(baseDir: string, relativeOrName: string): string {
  const normalizedBase = path.resolve(baseDir);
  const candidate = path.resolve(normalizedBase, path.basename(relativeOrName));
  if (!candidate.startsWith(normalizedBase + path.sep)) {
    throw new Error('Invalid storage path boundary');
  }
  return candidate;
}

export function sanitizeFileExt(filename: string, allowed: Set<string>, fallback: string): string {
  const ext = path.extname(filename || '').toLowerCase();
  return allowed.has(ext) ? ext : fallback;
}
