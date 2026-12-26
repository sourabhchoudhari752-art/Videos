import React, { useMemo, useState } from 'react';
import {
  Heart,
  Music,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { MusicTrack, PlaylistItem } from '../types/hub';
import { apiFetch, uploadFileChunked } from '../lib/api';
import { formatBytes, formatDuration } from '../lib/format';

interface MusicPlayerViewProps {
  tracks: MusicTrack[];
  playlists: PlaylistItem[];
  currentTrack: MusicTrack | null;
  isPlaying: boolean;
  onSelectTrack: (track: MusicTrack, queue: MusicTrack[]) => void;
  onTogglePlay: () => void;
  onTrackDeleted?: (trackId: string) => void;
  onRefresh: () => void;
}

export const MusicPlayerView: React.FC<MusicPlayerViewProps> = ({
  tracks,
  playlists,
  currentTrack,
  isPlaying,
  onSelectTrack,
  onTogglePlay,
  onTrackDeleted,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [playlistFilter, setPlaylistFilter] = useState('All');
  const [onlyFavs, setOnlyFavs] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [artistInput, setArtistInput] = useState('');
  const [albumInput, setAlbumInput] = useState('');
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const musicPlaylists = playlists.filter((p) => p.media_type === 'music');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tracks.filter((t) => {
      if (onlyFavs && !t.favorite) return false;
      if (playlistFilter !== 'All' && t.playlist !== playlistFilter) return false;
      if (q && !`${t.title} ${t.artist} ${t.album} ${t.playlist}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tracks, search, playlistFilter, onlyFavs]);

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadPct(0);
    try {
      const duration = await new Promise<number>((resolve) => {
        const url = URL.createObjectURL(file);
        const a = new Audio(url);
        a.preload = 'metadata';
        const timer = setTimeout(() => { URL.revokeObjectURL(url); resolve(0); }, 2000);
        a.onloadedmetadata = () => {
          clearTimeout(timer);
          const d = Number.isFinite(a.duration) ? a.duration : 0;
          URL.revokeObjectURL(url);
          resolve(d);
        };
        a.onerror = () => { clearTimeout(timer); URL.revokeObjectURL(url); resolve(0); };
      });
      await uploadFileChunked(
        'music',
        file,
        {
          title: file.name.replace(/\.[^.]+$/, ''),
          artist: artistInput.trim() || 'Unknown Artist',
          album: albumInput.trim() || 'Personal Library',
          durationSec: duration,
        },
        setUploadPct
      );
      setArtistInput('');
      setAlbumInput('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audio import failed.');
    } finally {
      setUploadPct(null);
      e.target.value = '';
    }
  };

  const handleCreatePlaylist = async () => {
    if (!newPlaylistName.trim()) return;
    await apiFetch('/api/playlists', {
      method: 'POST',
      body: JSON.stringify({ name: newPlaylistName.trim(), mediaType: 'music' }),
    });
    setNewPlaylistName('');
    onRefresh();
  };

  const recentlyPlayed = useMemo(
    () => [...tracks].filter((t) => t.last_played_at).sort((a, b) => (b.last_played_at || 0) - (a.last_played_at || 0)).slice(0, 4),
    [tracks]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">My Music Player</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Background offline audio playback while browsing games, videos, and Code Studio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={artistInput}
            onChange={(e) => setArtistInput(e.target.value)}
            placeholder="Artist (optional)"
            className="px-3 py-2 rounded-lg bg-[#151921] border border-white/10 text-xs text-white w-36"
          />
          <input
            type="text"
            value={albumInput}
            onChange={(e) => setAlbumInput(e.target.value)}
            placeholder="Album (optional)"
            className="px-3 py-2 rounded-lg bg-[#151921] border border-white/10 text-xs text-white w-36"
          />
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Import Audio
            <input type="file" accept=".mp3,.wav,.ogg,.m4a,.flac,.aac,audio/*" onChange={handleImport} className="hidden" />
          </label>
        </div>
      </div>

      {uploadPct !== null && (
        <div className="surface-panel rounded-xl p-3">
          <div className="flex justify-between text-xs text-zinc-300 mb-1.5">
            <span>Saving track into local storage...</span>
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

      {recentlyPlayed.length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {recentlyPlayed.map((t) => (
            <button
              key={t.id}
              onClick={() => onSelectTrack(t, filtered)}
              className="surface-card rounded-xl p-3.5 flex items-center gap-3 text-left"
            >
              <div className="w-11 h-11 rounded-lg bg-rose-600/20 text-rose-400 flex items-center justify-center shrink-0">
                <Music className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-medium text-white truncate">{t.title}</div>
                <div className="text-xs text-zinc-400 truncate">{t.artist}</div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search songs, artists, or albums..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#12161e] border border-white/10 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
          />
        </div>
        <select value={playlistFilter} onChange={(e) => setPlaylistFilter(e.target.value)} className="px-3 py-2 rounded-lg bg-[#12161e] border border-white/10 text-xs text-white">
          <option value="All">All Playlists</option>
          {musicPlaylists.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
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

      {/* Track Table */}
      {filtered.length === 0 ? (
        <div className="surface-panel rounded-2xl p-12 text-center">
          <Music className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
          <h3 className="text-base font-medium text-white">Your music library is empty</h3>
          <p className="text-sm text-zinc-400 mt-1 max-w-md mx-auto">
            Import MP3, WAV, or OGG files to listen offline with shuffle, repeat, playlists, and persistent playback.
          </p>
        </div>
      ) : (
        <div className="surface-panel rounded-2xl overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/5 text-xs text-zinc-400">
              <tr>
                <th className="py-3 px-4 font-medium w-12" />
                <th className="py-3 px-4 font-medium">Title</th>
                <th className="py-3 px-4 font-medium">Artist</th>
                <th className="py-3 px-4 font-medium">Playlist</th>
                <th className="py-3 px-4 font-medium text-right">Size</th>
                <th className="py-3 px-4 font-medium text-right">Duration</th>
                <th className="py-3 px-4 font-medium text-right w-24" />
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filtered.map((t) => {
                const active = currentTrack?.id === t.id;
                return (
                  <tr key={t.id} className={`hover:bg-white/[0.025] ${active ? 'bg-rose-600/10' : ''}`}>
                    <td className="py-2.5 px-4">
                      <button
                        onClick={() => (active ? onTogglePlay() : onSelectTrack(t, filtered))}
                        className="w-8 h-8 rounded-full bg-[#1d222d] hover:bg-rose-600 text-white flex items-center justify-center transition-colors"
                      >
                        {active && isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                      </button>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-white truncate max-w-[240px]">{t.title}</div>
                      <div className="text-xs text-zinc-500 truncate max-w-[240px]">{t.album}</div>
                    </td>
                    <td className="py-2.5 px-4 text-zinc-300 text-xs">{t.artist}</td>
                    <td className="py-2.5 px-4">
                      <select
                        value={t.playlist}
                        onChange={async (e) => {
                          await apiFetch(`/api/music/${encodeURIComponent(t.id)}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ playlist: e.target.value }),
                          });
                          onRefresh();
                        }}
                        className="text-xs bg-[#0d1016] border border-white/10 rounded px-2 py-1 text-zinc-300"
                      >
                        <option value="">None</option>
                        {musicPlaylists.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
                      </select>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-zinc-400 tabular-nums">
                      {formatBytes(t.size_bytes)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-zinc-400 tabular-nums">
                      {formatDuration(t.duration_sec)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/music/${encodeURIComponent(t.id)}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ favorite: !t.favorite }),
                            });
                            onRefresh();
                          }}
                          className={`p-1.5 rounded ${t.favorite ? 'text-rose-400' : 'text-zinc-500 hover:text-white'}`}
                        >
                          <Heart className="w-3.5 h-3.5" fill={t.favorite ? 'currentColor' : 'none'} />
                        </button>
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/music/${encodeURIComponent(t.id)}`, { method: 'DELETE' });
                            onTrackDeleted?.(t.id);
                            onRefresh();
                          }}
                          className="p-1.5 rounded text-zinc-500 hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
