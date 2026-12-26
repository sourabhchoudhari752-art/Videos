import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Heart,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { GameItem, GameProgress } from '../types/hub';
import { soundEngine } from '../lib/sound';
import { ArcadeCanvasEngine } from './engines/ArcadeCanvasEngines';
import { SportsCanvasEngine } from './engines/SportsCanvasEngines';
import { PuzzleStrategyEngine } from './engines/PuzzleStrategyEngines';

interface GamePlayerModalProps {
  game: GameItem;
  progress?: GameProgress;
  isFavorite: boolean;
  onToggleFavorite: (gameId: string) => void;
  onSaveProgress: (game: GameItem, score: number, level: number, logHistory: boolean) => void;
  onClose: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class GameErrorBoundary extends React.Component<
  { children: React.ReactNode; onRestart: () => void },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch() {
    // Error handled gracefully by fallback UI
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center gap-4 bg-[#090b0f] p-6 text-center">
          <p className="text-base font-semibold text-white">This game ran into an unexpected error.</p>
          <p className="text-xs text-zinc-400">Your hub and saved library are safe. Restart to continue playing.</p>
          <button
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onRestart();
            }}
            className="px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold"
          >
            Restart Game
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export const GamePlayerModal: React.FC<GamePlayerModalProps> = ({
  game,
  progress,
  isFavorite,
  onToggleFavorite,
  onSaveProgress,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef(game);
  gameRef.current = game;
  const onSaveRef = useRef(onSaveProgress);
  onSaveRef.current = onSaveProgress;

  // Launch immediately into gameplay with zero artificial loading delay
  const [stage, setStage] = useState<'playing' | 'gameover'>('playing');
  const [paused, setPaused] = useState(false);
  const [score, setScore] = useState(0);
  const [level, setLevel] = useState(1);
  const [bestScore, setBestScore] = useState(progress?.best_score || 0);
  const [restartKey, setRestartKey] = useState(0);
  const [volume, setVolume] = useState(soundEngine.getVolume());
  const [muted, setMuted] = useState(soundEngine.isMuted());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);

  // Only reset modal state when switching to a genuinely different game ID
  useEffect(() => {
    setStage('playing');
    setPaused(false);
    setScore(0);
    setLevel(1);
    setBestScore(progress?.best_score || 0);
    setIframeLoaded(false);
    setRestartKey((k) => k + 1);
  }, [game.id]);

  useEffect(() => {
    if (!game.isImported || iframeLoaded) return;
    const t = setTimeout(() => setIframeLoaded(true), 1200);
    return () => clearTimeout(t);
  }, [game.id, game.isImported, restartKey, iframeLoaded]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await containerRef.current.requestFullscreen();
    } catch {
      // Ignore fullscreen denial inside sandboxed iframe
    }
  };

  // Stable callbacks so canvas/game loops never restart during active play
  const handleScoreChange = useCallback((nextScore: number, nextLevel: number) => {
    setScore(nextScore);
    setLevel(nextLevel);
    setBestScore((prev) => (nextScore > prev ? nextScore : prev));
  }, []);

  const handleGameOver = useCallback((finalScore: number, finalLevel: number) => {
    setScore(finalScore);
    setLevel(finalLevel);
    setBestScore((prev) => (finalScore > prev ? finalScore : prev));
    setStage('gameover');
    onSaveRef.current(gameRef.current, finalScore, finalLevel, true);
  }, []);

  const handleRestart = () => {
    setScore(0);
    setLevel(1);
    setPaused(false);
    setIframeLoaded(false);
    setRestartKey((k) => k + 1);
    setStage('playing');
  };

  const renderGameEngine = () => {
    if (game.isImported && game.playUrl) {
      return (
        <div className="relative w-full h-full bg-black rounded-lg overflow-hidden">
          {!iframeLoaded && (
            <div className="absolute top-0 inset-x-0 h-1 bg-zinc-900 z-10 pointer-events-none overflow-hidden">
              <div className="h-full bg-rose-600 w-2/3 animate-pulse" />
            </div>
          )}
          <iframe
            key={restartKey}
            src={game.playUrl}
            title={game.title}
            sandbox="allow-scripts allow-pointer-lock"
            allow="autoplay; fullscreen; gamepad; pointer-lock"
            onLoad={() => setIframeLoaded(true)}
            className="w-full h-full border-0 bg-black rounded-lg"
          />
        </div>
      );
    }

    const common = {
      game,
      paused,
      onScoreChange: handleScoreChange,
      onGameOver: handleGameOver,
      restartKey,
    };

    if (['cricket_master', 'football_striker', 'sports_rally'].includes(game.engine)) {
      return <SportsCanvasEngine {...common} />;
    }
    if (
      ['tile_match', 'sliding_merge', 'memory_matrix', 'logic_quiz', 'board_strategy', 'tower_defense', 'city_sim'].includes(
        game.engine
      )
    ) {
      return <PuzzleStrategyEngine {...common} />;
    }
    return <ArcadeCanvasEngine {...common} />;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/92 flex items-center justify-center p-2 sm:p-5">
      <div
        ref={containerRef}
        className="w-full max-w-6xl h-[92vh] bg-[#0e1116] border border-white/10 rounded-2xl flex flex-col overflow-hidden"
      >
        {/* Top Launcher Control Bar */}
        <div className="flex items-center justify-between gap-4 px-5 py-3 border-b border-white/10 bg-[#12161e] shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-white truncate">{game.title}</h2>
            <p className="text-xs text-zinc-400 truncate">
              {game.category} · Best {bestScore.toLocaleString()}
              {progress?.play_count ? ` · ${progress.play_count} plays` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!game.isImported && stage === 'playing' && (
              <>
                <span className="hidden md:inline font-mono text-xs text-zinc-300 tabular-nums mr-2">
                  Score {score.toLocaleString()} · Lv {level}
                </span>
                <button
                  onClick={() => setPaused((p) => !p)}
                  className="p-2 rounded-lg bg-[#1c212b] hover:bg-[#262d3b] text-zinc-200 transition-colors"
                  title={paused ? 'Resume' : 'Pause'}
                >
                  {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
              </>
            )}

            <button
              onClick={handleRestart}
              className="p-2 rounded-lg bg-[#1c212b] hover:bg-[#262d3b] text-zinc-200 transition-colors"
              title="Restart game"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              onClick={() => onToggleFavorite(game.id)}
              className={`p-2 rounded-lg transition-colors ${
                isFavorite ? 'bg-rose-600/20 text-rose-400' : 'bg-[#1c212b] hover:bg-[#262d3b] text-zinc-300'
              }`}
              title="Favorite"
            >
              <Heart className="w-4 h-4" fill={isFavorite ? 'currentColor' : 'none'} />
            </button>

            <div className="hidden sm:flex items-center gap-1.5 bg-[#1c212b] px-2.5 py-1.5 rounded-lg">
              <button
                onClick={() => {
                  const next = !muted;
                  setMuted(next);
                  soundEngine.setMuted(next);
                }}
                className="text-zinc-300 hover:text-white"
                title="Mute / Unmute"
              >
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
                  soundEngine.setVolume(v);
                  soundEngine.setMuted(v === 0);
                }}
                className="w-16 accent-rose-600"
                aria-label="Game volume"
              />
            </div>

            <button
              onClick={toggleFullscreen}
              className="p-2 rounded-lg bg-[#1c212b] hover:bg-[#262d3b] text-zinc-200 transition-colors"
              title="Fullscreen"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              onClick={() => {
                if (!game.isImported && score > 0 && stage === 'playing') {
                  onSaveRef.current(gameRef.current, score, level, true);
                }
                onClose();
              }}
              className="p-2 rounded-lg bg-[#1c212b] hover:bg-rose-600 text-zinc-200 hover:text-white transition-colors"
              title="Close game"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Play Viewport — Instant Launch */}
        <div className="relative flex-1 min-h-0 bg-[#090b0f] overflow-hidden">
          {stage === 'playing' && (
            <GameErrorBoundary key={`${game.id}-${restartKey}`} onRestart={handleRestart}>
              {renderGameEngine()}
            </GameErrorBoundary>
          )}

          {stage === 'playing' && paused && !game.isImported && (
            <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-4">
              <h3 className="text-2xl font-semibold text-white">Paused</h3>
              <button
                onClick={() => setPaused(false)}
                className="px-6 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold"
              >
                Resume Game
              </button>
            </div>
          )}

          {stage === 'gameover' && (
            <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center p-6 text-center gap-4">
              <p className="text-xs text-zinc-400">Session Complete</p>
              <h3 className="text-3xl font-bold text-white">{game.title}</h3>
              <div className="flex gap-8 font-mono tabular-nums mt-2">
                <div>
                  <div className="text-xs text-zinc-400">Score</div>
                  <div className="text-2xl font-bold text-white">{score.toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-xs text-zinc-400">Best</div>
                  <div className="text-2xl font-bold text-rose-400">{bestScore.toLocaleString()}</div>
                </div>
              </div>
              <div className="flex gap-3 mt-4">
                <button
                  onClick={handleRestart}
                  className="px-7 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold"
                >
                  Play Again
                </button>
                <button
                  onClick={onClose}
                  className="px-6 py-2.5 rounded-lg bg-[#1c212b] hover:bg-[#252c3b] text-zinc-200 text-sm font-medium border border-white/10"
                >
                  Back to Library
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Quiet Controls Footer */}
        <div className="px-5 py-2 border-t border-white/5 bg-[#10131a] flex items-center justify-between text-xs text-zinc-400 shrink-0">
          <span className="truncate">{game.controls}</span>
          <span className="whitespace-nowrap ml-4">Instant Offline Play</span>
        </div>
      </div>
    </div>
  );
};
