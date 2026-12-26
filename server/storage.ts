import fs from 'node:fs';
import path from 'node:path';
import { STORAGE_DIRS, STORAGE_ROOT, STORAGE_TARGET_BYTES, ensureStorageDirs, type StorageBucketKey } from './config.js';

function folderSize(dirPath: string): { bytes: number; fileCount: number } {
  if (!fs.existsSync(dirPath)) return { bytes: 0, fileCount: 0 };
  let bytes = 0;
  let fileCount = 0;
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return { bytes: 0, fileCount: 0 };
  }
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const sub = folderSize(fullPath);
      bytes += sub.bytes;
      fileCount += sub.fileCount;
    } else if (entry.isFile()) {
      try {
        bytes += fs.statSync(fullPath).size;
        fileCount += 1;
      } catch {
        // Ignore transient temp files
      }
    }
  }
  return { bytes, fileCount };
}

export interface StorageOverview {
  storagePath: string;
  targetCapacityBytes: number;
  diskTotalBytes: number;
  diskFreeBytes: number;
  diskUsedBytes: number;
  effectiveCapacityBytes: number;
  hubUsedBytes: number;
  hubAvailableBytes: number;
  usagePercent: number;
  warningLevel: 'nominal' | 'warning' | 'critical';
  categories: Record<StorageBucketKey, { label: string; bytes: number; fileCount: number }>;
}

const BUCKET_LABELS: Record<StorageBucketKey, string> = {
  games: 'Built-in Games',
  imported_games: 'Imported Game Projects',
  videos: 'Videos and Lectures',
  music: 'Music and Audio',
  code_projects: 'Saved Code Projects',
  thumbnails: 'Thumbnails and Metadata',
  db: 'Local SQLite Database',
  settings: 'Application Settings',
};

export function getDiskStats(): { totalBytes: number; freeBytes: number } {
  ensureStorageDirs();
  try {
    const stats = fs.statfsSync(STORAGE_ROOT);
    const totalBytes = Number(stats.blocks) * Number(stats.bsize);
    const freeBytes = Number(stats.bavail) * Number(stats.bsize);
    return { totalBytes, freeBytes };
  } catch {
    return { totalBytes: STORAGE_TARGET_BYTES, freeBytes: STORAGE_TARGET_BYTES };
  }
}

export function getStorageOverview(builtInGameEstimateBytes = 148 * 1024 * 1024): StorageOverview {
  ensureStorageDirs();
  const { totalBytes, freeBytes } = getDiskStats();
  const diskUsedBytes = Math.max(0, totalBytes - freeBytes);

  const buckets = {} as StorageOverview['categories'];
  let hubUsedBytes = 0;

  (Object.keys(BUCKET_LABELS) as StorageBucketKey[]).forEach((key) => {
    const measured = folderSize(STORAGE_DIRS[key]);
    buckets[key] = {
      label: BUCKET_LABELS[key],
      bytes: key === 'games' ? Math.max(measured.bytes, builtInGameEstimateBytes) : measured.bytes,
      fileCount: key === 'games' ? Math.max(measured.fileCount, 350) : measured.fileCount,
    };
    hubUsedBytes += buckets[key].bytes;
  });

  // Cap effective capacity realistically by actual disk free space + current hub usage
  const maxAvailableToHub = hubUsedBytes + freeBytes;
  const effectiveCapacityBytes = Math.min(STORAGE_TARGET_BYTES, maxAvailableToHub);
  const hubAvailableBytes = Math.max(0, effectiveCapacityBytes - hubUsedBytes);
  const usagePercent =
    effectiveCapacityBytes > 0 ? Math.min(100, (hubUsedBytes / effectiveCapacityBytes) * 100) : 0;

  let warningLevel: StorageOverview['warningLevel'] = 'nominal';
  if (usagePercent >= 90 || freeBytes < 500 * 1024 * 1024) {
    warningLevel = 'critical';
  } else if (usagePercent >= 75 || freeBytes < 2 * 1024 * 1024 * 1024) {
    warningLevel = 'warning';
  }

  return {
    storagePath: STORAGE_ROOT,
    targetCapacityBytes: STORAGE_TARGET_BYTES,
    diskTotalBytes: totalBytes,
    diskFreeBytes: freeBytes,
    diskUsedBytes,
    effectiveCapacityBytes,
    hubUsedBytes,
    hubAvailableBytes,
    usagePercent: Number(usagePercent.toFixed(2)),
    warningLevel,
    categories: buckets,
  };
}

export function hasDiskSpaceFor(bytesNeeded: number): { ok: boolean; freeBytes: number } {
  const { freeBytes } = getDiskStats();
  const safetyBuffer = 100 * 1024 * 1024; // 100 MB safety cushion
  return { ok: freeBytes > bytesNeeded + safetyBuffer, freeBytes };
}

export function cleanupTmpDir(): void {
  if (!fs.existsSync(STORAGE_DIRS.tmp)) return;
  for (const name of fs.readdirSync(STORAGE_DIRS.tmp)) {
    const full = path.join(STORAGE_DIRS.tmp, name);
    try {
      fs.rmSync(full, { recursive: true, force: true });
    } catch {
      // Ignore locked temp file
    }
  }
}

export function wipeManagedStorageFiles(): { deletedFiles: number; freedBytes: number } {
  ensureStorageDirs();
  let deletedFiles = 0;
  let freedBytes = 0;

  const rootResolved = path.resolve(STORAGE_ROOT);
  for (const key of Object.keys(STORAGE_DIRS) as (keyof typeof STORAGE_DIRS)[]) {
    const dirPath = path.resolve(STORAGE_DIRS[key]);
    if (!dirPath.startsWith(rootResolved + path.sep)) continue;
    const stats = folderSize(dirPath);
    deletedFiles += stats.fileCount;
    freedBytes += stats.bytes;
    fs.rmSync(dirPath, { recursive: true, force: true });
    fs.mkdirSync(dirPath, { recursive: true });
  }

  return { deletedFiles, freedBytes };
}
