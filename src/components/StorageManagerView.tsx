import React from 'react';
import { AlertTriangle, Folder, HardDrive, RefreshCw } from 'lucide-react';
import type { StorageOverview } from '../types/hub';
import { formatBytes } from '../lib/format';

interface StorageManagerViewProps {
  storage: StorageOverview | null;
  onRefresh: () => void;
}

const BUCKET_COLORS: Record<string, string> = {
  games: '#E11D48',
  imported_games: '#F97316',
  videos: '#3B82F6',
  music: '#10B981',
  code_projects: '#8B5CF6',
  thumbnails: '#F59E0B',
  db: '#14B8A6',
  settings: '#64748B',
};

export const StorageManagerView: React.FC<StorageManagerViewProps> = ({ storage, onRefresh }) => {
  if (!storage) {
    return (
      <div className="surface-panel rounded-2xl p-8 text-center text-sm text-zinc-400">
        Loading real local disk storage metrics...
      </div>
    );
  }

  const entries = Object.entries(storage.categories) as [
    keyof StorageOverview['categories'],
    { label: string; bytes: number; fileCount: number }
  ][];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Local Storage Manager</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Real filesystem usage inside your computer’s dedicated entertainment folder.
          </p>
        </div>
        <button
          onClick={onRefresh}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1a1f29] hover:bg-[#242b38] text-xs font-medium text-zinc-200"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh Usage
        </button>
      </div>

      {storage.warningLevel !== 'nominal' && (
        <div
          className={`p-4 rounded-xl border flex items-start gap-3 text-sm ${
            storage.warningLevel === 'critical'
              ? 'bg-rose-500/10 border-rose-500/40 text-rose-200'
              : 'bg-amber-500/10 border-amber-500/40 text-amber-200'
          }`}
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">
              {storage.warningLevel === 'critical' ? 'Storage Nearly Full' : 'Approaching Storage Capacity'}
            </div>
            <p className="text-xs opacity-90 mt-0.5">
              Free disk space on your local drive is checked before every large video, audio, or game import.
            </p>
          </div>
        </div>
      )}

      {/* Key Storage Metrics */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-panel rounded-xl p-5">
          <div className="text-xs text-zinc-400">Hub Target Budget</div>
          <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1.5">
            {formatBytes(storage.targetCapacityBytes)}
          </div>
          <div className="text-xs text-zinc-500 mt-1">
            {Math.round(storage.targetCapacityBytes / (1024 * 1024 * 1024))} GB managed limit
          </div>
        </div>
        <div className="surface-panel rounded-xl p-5">
          <div className="text-xs text-zinc-400">Hub Storage Used</div>
          <div className="text-2xl font-mono font-bold text-rose-400 tabular-nums mt-1.5">
            {formatBytes(storage.hubUsedBytes)}
          </div>
          <div className="text-xs text-zinc-500 mt-1 tabular-nums">{storage.usagePercent}% of target capacity</div>
        </div>
        <div className="surface-panel rounded-xl p-5">
          <div className="text-xs text-zinc-400">Hub Space Remaining</div>
          <div className="text-2xl font-mono font-bold text-emerald-400 tabular-nums mt-1.5">
            {formatBytes(storage.hubAvailableBytes)}
          </div>
          <div className="text-xs text-zinc-500 mt-1">Available within budget</div>
        </div>
        <div className="surface-panel rounded-xl p-5">
          <div className="text-xs text-zinc-400">Actual OS Disk Free</div>
          <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1.5">
            {formatBytes(storage.diskFreeBytes)}
          </div>
          <div className="text-xs text-zinc-500 mt-1 tabular-nums">of {formatBytes(storage.diskTotalBytes)} volume</div>
        </div>
      </div>

      {/* Allocation Bar */}
      <div className="surface-panel rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm font-medium text-white">
            <HardDrive className="w-4 h-4 text-rose-500" />
            <span>Usage Breakdown</span>
          </div>
          <span className="text-xs font-mono text-zinc-400 tabular-nums">
            {formatBytes(storage.hubUsedBytes)} / {formatBytes(storage.effectiveCapacityBytes)}
          </span>
        </div>

        <div className="h-3 w-full rounded-full bg-[#0c0f14] overflow-hidden flex">
          {entries.map(([key, bucket]) => {
            const pct = storage.effectiveCapacityBytes > 0 ? (bucket.bytes / storage.effectiveCapacityBytes) * 100 : 0;
            if (pct <= 0) return null;
            return (
              <div
                key={key}
                style={{ width: `${Math.max(0.4, pct)}%`, backgroundColor: BUCKET_COLORS[key] || '#E11D48' }}
                title={`${bucket.label}: ${formatBytes(bucket.bytes)}`}
              />
            );
          })}
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          {entries.map(([key, bucket]) => (
            <div key={key} className="flex items-center justify-between p-3 rounded-lg bg-[#0d1016]">
              <div className="min-w-0 pr-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: BUCKET_COLORS[key] }} />
                  <span className="text-xs font-medium text-zinc-200 truncate">{bucket.label}</span>
                </div>
                <div className="text-[11px] text-zinc-500 mt-0.5 pl-4 tabular-nums">
                  {bucket.fileCount} item{bucket.fileCount === 1 ? '' : 's'}
                </div>
              </div>
              <span className="font-mono text-xs text-zinc-200 tabular-nums shrink-0">
                {formatBytes(bucket.bytes)}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Folder Path & Multi-Device Info */}
      <div className="surface-panel rounded-xl p-5 flex items-start gap-3">
        <Folder className="w-5 h-5 text-zinc-400 shrink-0 mt-0.5" />
        <div className="min-w-0 space-y-1.5">
          <div className="text-sm font-medium text-white">Managed Storage Folder & Cross-Device Access</div>
          <div className="font-mono text-xs text-zinc-400 break-all">{storage.storagePath}</div>
          <p className="text-xs text-zinc-500 leading-relaxed">
            Every device (phone, tablet, or laptop) that opens this same server URL shares the saved videos, music, uploaded games, favorites, progress, playlists, and code projects stored in this folder.
          </p>
          <p className="text-xs text-amber-300/90 leading-relaxed">
            For permanent 100 GB storage that never resets, host this hub on your personal computer or home server with a persistent folder. Temporary cloud preview containers can clear local files when restarted.
          </p>
        </div>
      </div>
    </div>
  );
};
