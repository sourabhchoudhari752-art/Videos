import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Film,
  Heart,
  Maximize2,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { PlaylistItem, VideoItem } from '../types/hub';
import { apiFetch, uploadFileChunked } from '../lib/api';
import { formatBytes, formatDuration } from '../lib/format';

interface VideoCollectionViewProps {
  videos: VideoItem[];
  playlists: PlaylistItem[];
  onRefresh: () => void;
}

async function captureVideoMeta(file: File): Promise<{ duration: number; thumbnail: string | null }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.playsInline = true;
    v.src = url;
    let settled = false;
    let knownDuration = 0;
    const done = (duration: number, thumbnail: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      resolve({ duration, thumbnail });
    };
    const timer = setTimeout(() => done(knownDuration, null), 1800);
    const snap = () => {
      try {
        if (!v.videoWidth || !v.videoHeight) {
          done(knownDuration, null);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 180;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(v, 0, 0, 320, 180);
        done(knownDuration, canvas.toDataURL('image/jpeg', 0.65));
      } catch {
        done(knownDuration, null);
      }
    };
    v.onloadedmetadata = () => {
      knownDuration = Number.isFinite(v.duration) ? v.duration : 0;
    };
    v.onloadeddata = () => {
      knownDuration = Number.isFinite(v.duration) ? v.duration : knownDuration;
      const target = knownDuration > 0.2 ? Math.min(1, knownDuration * 0.15) : 0;
      if (Math.abs(target - v.currentTime) < 0.05) {
        snap();
      } else {
        v.onseeked = snap;
        v.currentTime = target;
      }
    };
    v.onerror = () => done(knownDuration, null);
  });
}

export const VideoCollectionView: React.FC<VideoCollectionViewProps> = ({
  videos,
  playlists,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState('All');
  const [playlistFilter, setPlaylistFilter] = useState('All');
  const [onlyFavs, setOnlyFavs] = useState(false);
  const [activeVideo, setActiveVideo] = useState<VideoItem | null>(null);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [targetFolder, setTargetFolder] = useState('Lectures');
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [repairing, setRepairing] = useState(false);
  const [videoRetryKey, setVideoRetryKey] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastSavedPos = useRef(0);

  const folders = useMemo(() => {
    const set = new Set<string>(['All', 'General', 'Lectures', 'Movies', 'Tutorials']);
    videos.forEach((v) => set.add(v.folder || 'General'));
    return Array.from(set);
  }, [videos]);

  const videoPlaylists = playlists.filter((p) => p.media_type === 'video');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return videos.filter((v) => {
      if (onlyFavs && !v.favorite) return false;
      if (folderFilter !== 'All' && v.folder !== folderFilter) return false;
      if (playlistFilter !== 'All' && v.playlist !== playlistFilter) return false;
      if (q && !`${v.title} ${v.folder} ${v.playlist}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [videos, search, folderFilter, playlistFilter, onlyFavs]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
  }, [playbackRate, activeVideo]);

  useEffect(() => {
    lastSavedPos.current = 0;
    setPlaybackError(null);
    setRepairing(false);
    setVideoRetryKey(0);
  }, [activeVideo?.id]);

  const handleRepairVideo = async () => {
    if (!activeVideo || repairing) return;
    setRepairing(true);
    setPlaybackError(null);
    try {
      const updated = await apiFetch<VideoItem>(`/api/videos/${encodeURIComponent(activeVideo.id)}/repair`, {
        method: 'POST',
      });
      setActiveVideo(updated);
      setVideoRetryKey((k) => k + 1);
      onRefresh();
    } catch (err) {
      setPlaybackError(err instanceof Error ? err.message : 'Unable to repair this video.');
    } finally {
      setRepairing(false);
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadPct(0);
    try {
      const meta = await captureVideoMeta(file);
      await uploadFileChunked(
        'video',
        file,
        {
          title: file.name.replace(/\.[^.]+$/, ''),
          folder: targetFolder,
          durationSec: meta.duration,
          thumbnailData: meta.thumbnail || undefined,
        },
        setUploadPct
      );
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Video import failed.');
    } finally {
      setUploadPct(null);
      e.target.value = '';
    }
  };

  const handleCreatePlaylist = async () => {
    if (!newPlaylistName.trim()) return;
    await apiFetch('/api/playlists', {
      method: 'POST',
      body: JSON.stringify({ name: newPlaylistName.trim(), mediaType: 'video' }),
    });
    setNewPlaylistName('');
    onRefresh();
  };

  const savePosition = async (v: VideoItem, pos: number, dur: number, force = false) => {
    if (!Number.isFinite(pos) || pos < 0) return;
    if (!force && Math.abs(pos - lastSavedPos.current) < 2) return;
    const safeDur = Number.isFinite(dur) && dur > 0 ? dur : 0;
    lastSavedPos.current = pos;
    await apiFetch(`/api/videos/${encodeURIComponent(v.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ lastPositionSec: pos, durationSec: safeDur }),
    }).catch(() => undefined);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">My Video Collection</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Store local MP4 and WebM videos, lectures, and tutorials with playback resume.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={targetFolder}
            onChange={(e) => setTargetFolder(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#151921] border border-white/10 text-xs text-white"
          >
            <option value="Lectures">Folder: Lectures</option>
            <option value="Tutorials">Folder: Tutorials</option>
            <option value="Movies">Folder: Movies</option>
            <option value="General">Folder: General</option>
          </select>
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Import Video
            <input type="file" accept=".mp4,.webm,.mov,.mkv,.m4v,.ogg,video/*" onChange={handleImport} className="hidden" />
          </label>
        </div>
      </div>

      {uploadPct !== null && (
        <div className="surface-panel rounded-xl p-3">
          <div className="flex justify-between text-xs text-zinc-300 mb-1.5">
            <span>Copying video into local managed storage...</span>
            <span className="font-mono tabular-nums">{uploadPct}%</span>
          </div>
          <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
            <div className="h-full bg-rose-600 transition-all" style={{ width: `${uploadPct}%` }} />
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300">{error}</div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search videos or lectures..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#12161e] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
          />
        </div>

        <select value={folderFilter} onChange={(e) => setFolderFilter(e.target.value)} className="px-3 py-2 rounded-lg bg-[#12161e] border border-white/10 text-xs text-white">
          {folders.map((f) => <option key={f} value={f}>{f === 'All' ? 'All Folders' : f}</option>)}
        </select>

        <select value={playlistFilter} onChange={(e) => setPlaylistFilter(e.target.value)} className="px-3 py-2 rounded-lg bg-[#12161e] border border-white/10 text-xs text-white">
          <option value="All">All Playlists</option>
          {videoPlaylists.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
        </select>

        <button
          onClick={() => setOnlyFavs((f) => !f)}
          className={`px-3 py-2 rounded-lg text-xs font-medium border ${
            onlyFavs ? 'bg-rose-600/20 border-rose-500/40 text-rose-300' : 'bg-[#12161e] border-white/10 text-zinc-300'
          }`}
        >
          Favorites
        </button>

        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={newPlaylistName}
            onChange={(e) => setNewPlaylistName(e.target.value)}
            placeholder="New playlist"
            className="px-2.5 py-1.5 rounded-lg bg-[#12161e] border border-white/10 text-xs text-white w-32"
          />
          <button onClick={handleCreatePlaylist} className="p-2 rounded-lg bg-[#1a1f29] hover:bg-[#242b38] text-zinc-200" title="Create playlist">
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Grid */}
      {filtered.length === 0 ? (
        <div className="surface-panel rounded-2xl p-12 text-center">
          <Film className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
          <h3 className="text-base font-medium text-white">No videos stored yet</h3>
          <p className="text-sm text-zinc-400 mt-1 max-w-md mx-auto">
            Import MP4 or WebM videos from your computer. Copies are saved locally with thumbnails and resume positions.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((v) => {
            const pct = v.duration_sec > 0 ? Math.min(100, Math.round((v.last_position_sec / v.duration_sec) * 100)) : 0;
            return (
              <div key={v.id} className="surface-card rounded-xl overflow-hidden flex flex-col">
                <button onClick={() => setActiveVideo(v)} className="relative aspect-video bg-[#0b0e14] group text-left">
                  {v.thumbnail_data ? (
                    <img src={v.thumbnail_data} alt={v.title} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-zinc-600">
                      <Film className="w-8 h-8" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <div className="w-11 h-11 rounded-full bg-rose-600 flex items-center justify-center text-white">
                      <Play className="w-5 h-5 fill-white ml-0.5" />
                    </div>
                  </div>
                  {pct > 2 && (
                    <div className="absolute bottom-0 inset-x-0 h-1 bg-zinc-800">
                      <div className="h-full bg-rose-600" style={{ width: `${pct}%` }} />
                    </div>
                  )}
                </button>
                <div className="p-3.5 flex-1 flex flex-col">
                  <h4 className="text-sm font-medium text-white truncate">{v.title}</h4>
                  <p className="text-xs text-zinc-400 mt-1 tabular-nums">
                    {v.folder} · {formatBytes(v.size_bytes)}
                    {v.duration_sec > 0 ? ` · ${formatDuration(v.duration_sec)}` : ''}
                  </p>
                  {pct > 2 && (
                    <p className="text-[11px] text-rose-400 mt-1 tabular-nums">
                      Resume at {formatDuration(v.last_position_sec)}
                    </p>
                  )}
                  <div className="mt-auto pt-3 flex items-center justify-between gap-2">
                    <select
                      value={v.playlist}
                      onChange={async (e) => {
                        await apiFetch(`/api/videos/${encodeURIComponent(v.id)}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ playlist: e.target.value }),
                        });
                        onRefresh();
                      }}
                      className="text-[11px] bg-[#0e1118] border border-white/10 rounded px-2 py-1 text-zinc-300 max-w-[130px]"
                    >
                      <option value="">No Playlist</option>
                      {videoPlaylists.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                    </select>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/videos/${encodeURIComponent(v.id)}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ favorite: !v.favorite }),
                          });
                          onRefresh();
                        }}
                        className={`p-1.5 rounded ${v.favorite ? 'text-rose-400' : 'text-zinc-500 hover:text-white'}`}
                        title="Favorite"
                      >
                        <Heart className="w-3.5 h-3.5" fill={v.favorite ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/videos/${encodeURIComponent(v.id)}`, { method: 'DELETE' });
                          if (activeVideo?.id === v.id) setActiveVideo(null);
                          onRefresh();
                        }}
                        className="p-1.5 rounded text-zinc-500 hover:text-rose-400"
                        title="Delete video"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Video Player Modal */}
      {activeVideo && (
        <div className="fixed inset-0 z-50 bg-black/92 flex items-center justify-center p-4">
          <div className="w-full max-w-5xl bg-[#101319] border border-white/10 rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-white/10">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-white truncate">{activeVideo.title}</h3>
                <p className="text-xs text-zinc-400">{activeVideo.folder} · {formatBytes(activeVideo.size_bytes)}</p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={playbackRate}
                  onChange={(e) => setPlaybackRate(Number(e.target.value))}
                  className="px-2.5 py-1.5 rounded-lg bg-[#1a1f29] text-xs text-white"
                  aria-label="Playback speed"
                >
                  {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => (
                    <option key={r} value={r}>{r}x</option>
                  ))}
                </select>
                <button
                  onClick={() => videoRef.current?.requestFullscreen?.().catch(() => undefined)}
                  className="p-2 rounded-lg bg-[#1a1f29] text-zinc-200 hover:bg-[#242b38]"
                  title="Fullscreen"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => {
                    const el = videoRef.current;
                    if (el && Number.isFinite(el.currentTime) && el.currentTime > 0) {
                      savePosition(activeVideo, el.currentTime, el.duration || 0, true);
                    }
                    onRefresh();
                    setActiveVideo(null);
                  }}
                  className="p-2 rounded-lg bg-[#1a1f29] text-zinc-200 hover:bg-rose-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {playbackError ? (
              <div className="p-10 text-center bg-black space-y-3">
                <p className="text-sm font-medium text-rose-400">{playbackError}</p>
                <p className="text-xs text-zinc-400">
                  Click Repair &amp; Play to optimize this file for fast browser streaming (H.264/AAC MP4), or try Retry Playback.
                </p>
                <div className="flex items-center justify-center gap-3 pt-1">
                  <button
                    onClick={handleRepairVideo}
                    disabled={repairing}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold"
                  >
                    {repairing ? 'Repairing...' : 'Repair & Play'}
                  </button>
                  <button
                    onClick={() => {
                      setPlaybackError(null);
                      setVideoRetryKey((k) => k + 1);
                    }}
                    className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
                  >
                    Retry Playback
                  </button>
                </div>
              </div>
            ) : (
              <video
                key={`${activeVideo.id}-${videoRetryKey}`}
                ref={videoRef}
                src={activeVideo.streamUrl}
                controls
                autoPlay
                playsInline
                preload="metadata"
                className="w-full max-h-[75vh] bg-black"
                onLoadedMetadata={(e) => {
                  const el = e.currentTarget;
                  el.playbackRate = playbackRate;
                  try {
                    if (
                      Number.isFinite(el.duration) &&
                      el.duration > 4 &&
                      activeVideo.last_position_sec > 2 &&
                      activeVideo.last_position_sec < el.duration - 2
                    ) {
                      el.currentTime = activeVideo.last_position_sec;
                    }
                  } catch {
                    // Ignore seek errors on streams without seekable metadata yet
                  }
                }}
                onTimeUpdate={(e) => {
                  const el = e.currentTarget;
                  savePosition(activeVideo, el.currentTime, Number.isFinite(el.duration) ? el.duration : 0);
                }}
                onPause={(e) => {
                  const el = e.currentTarget;
                  if (Number.isFinite(el.currentTime) && el.currentTime > 0) {
                    savePosition(activeVideo, el.currentTime, Number.isFinite(el.duration) ? el.duration : 0, true);
                  }
                }}
                onEnded={(e) => {
                  const el = e.currentTarget;
                  savePosition(activeVideo, 0, Number.isFinite(el.duration) ? el.duration : 0, true);
                }}
                onError={(e) => {
                  const code = e.currentTarget.error?.code;
                  const reason =
                    code === 2
                      ? 'Network stream interrupted while loading this video.'
                      : code === 3
                      ? 'Video decoding failed for this file.'
                      : code === 4
                      ? 'This video stream could not be loaded or decoded by the browser.'
                      : 'Unable to play this video format in the browser.';
                  setPlaybackError(reason);
                }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
