import React, { useEffect, useRef, useState } from 'react';
import {
  Music,
  Pause,
  Play,
  Repeat,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { MusicTrack } from '../types/hub';
import { apiFetch } from '../lib/api';
import { formatDuration } from '../lib/format';

interface PersistentAudioBarProps {
  track: MusicTrack;
  isPlaying: boolean;
  shuffle: boolean;
  repeat: boolean;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onClose: () => void;
  onTrackEnded: () => void;
}

export const PersistentAudioBar: React.FC<PersistentAudioBarProps> = ({
  track,
  isPlaying,
  shuffle,
  repeat,
  onTogglePlay,
  onNext,
  onPrev,
  onToggleShuffle,
  onToggleRepeat,
  onClose,
  onTrackEnded,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastSavedRef = useRef(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(track.duration_sec || 0);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [playError, setPlayError] = useState<string | null>(null);

  useEffect(() => {
    lastSavedRef.current = 0;
    setCurrentTime(0);
    setDuration(track.duration_sec || 0);
    setPlayError(null);
  }, [track.id, track.duration_sec]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.volume = muted ? 0 : volume;
  }, [volume, muted]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.play().catch(() => undefined);
    } else {
      el.pause();
    }
  }, [isPlaying, track.id]);

  return (
    <div className="fixed bottom-0 inset-x-0 z-40 bg-[#101319]/95 backdrop-blur-md border-t border-white/10 px-4 py-2.5">
      <audio
        ref={audioRef}
        src={track.streamUrl}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          setPlayError(null);
          setDuration(el.duration || track.duration_sec || 0);
          if (track.last_position_sec > 2 && track.last_position_sec < (el.duration || 0) - 2) {
            el.currentTime = track.last_position_sec;
          }
          if (isPlaying) el.play().catch(() => undefined);
          apiFetch(`/api/music/${encodeURIComponent(track.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ incrementPlay: true, durationSec: el.duration || 0 }),
          }).catch(() => undefined);
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          setCurrentTime(el.currentTime);
          if (Math.abs(el.currentTime - lastSavedRef.current) > 4) {
            lastSavedRef.current = el.currentTime;
            apiFetch(`/api/music/${encodeURIComponent(track.id)}`, {
              method: 'PATCH',
              body: JSON.stringify({ lastPositionSec: el.currentTime }),
            }).catch(() => undefined);
          }
        }}
        onPause={(e) => {
          const el = e.currentTarget;
          if (el.currentTime > 0 && !el.ended) {
            apiFetch(`/api/music/${encodeURIComponent(track.id)}`, {
              method: 'PATCH',
              body: JSON.stringify({ lastPositionSec: el.currentTime }),
            }).catch(() => undefined);
          }
        }}
        onEnded={() => {
          apiFetch(`/api/music/${encodeURIComponent(track.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ lastPositionSec: 0 }),
          }).catch(() => undefined);
          lastSavedRef.current = 0;
          if (repeat && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => undefined);
          } else {
            onTrackEnded();
          }
        }}
        onError={() => {
          setPlayError('Format not supported or audio stream unavailable.');
        }}
      />

      <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0 w-56 shrink-0">
          <div className="w-10 h-10 rounded-lg bg-rose-600/20 text-rose-400 flex items-center justify-center shrink-0">
            <Music className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-medium text-white truncate">{track.title}</div>
            <div className={`text-xs truncate ${playError ? 'text-rose-400' : 'text-zinc-400'}`}>
              {playError || track.artist}
            </div>
          </div>
        </div>

        <div className="flex-1 max-w-xl flex flex-col items-center gap-1">
          <div className="flex items-center gap-3">
            <button onClick={onToggleShuffle} className={`p-1 ${shuffle ? 'text-rose-400' : 'text-zinc-400 hover:text-white'}`} title="Shuffle">
              <Shuffle className="w-3.5 h-3.5" />
            </button>
            <button onClick={onPrev} className="p-1 text-zinc-300 hover:text-white" title="Previous">
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              onClick={onTogglePlay}
              className="w-8 h-8 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center"
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <button onClick={onNext} className="p-1 text-zinc-300 hover:text-white" title="Next">
              <SkipForward className="w-4 h-4" />
            </button>
            <button onClick={onToggleRepeat} className={`p-1 ${repeat ? 'text-rose-400' : 'text-zinc-400 hover:text-white'}`} title="Repeat">
              <Repeat className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="w-full flex items-center gap-2 text-[10px] font-mono text-zinc-400 tabular-nums">
            <span className="w-8 text-right">{formatDuration(currentTime)}</span>
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.5}
              value={Math.min(currentTime, duration || 1)}
              onChange={(e) => {
                const t = Number(e.target.value);
                setCurrentTime(t);
                if (audioRef.current) audioRef.current.currentTime = t;
              }}
              className="flex-1 accent-rose-600 h-1"
            />
            <span className="w-8">{formatDuration(duration)}</span>
          </div>
        </div>

        <div className="hidden md:flex items-center gap-2 w-40 justify-end shrink-0">
          <button onClick={() => setMuted((m) => !m)} className="text-zinc-400 hover:text-white">
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => {
              const v = Number(e.target.value);
              setVolume(v);
              setMuted(v === 0);
            }}
            className="w-20 accent-rose-600"
          />
          <button onClick={onClose} className="ml-1 text-zinc-500 hover:text-white" title="Close player">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
