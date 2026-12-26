import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertOctagon,
  Clock,
  Code2,
  Film,
  Gamepad2,
  Grid3X3,
  HardDrive,
  Heart,
  Home,
  LogOut,
  Menu,
  Music,
  Play,
  Plus,
  Search,
  Settings,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { BUILT_IN_GAMES, getCategoryCounts } from './games/catalog';
import { GameThumbnail } from './games/GameThumbnail';
import { GamePlayerModal } from './games/GamePlayerModal';
import { LoginView } from './components/LoginView';
import { AddGameModal } from './components/AddGameModal';
import { CodeStudioView } from './components/CodeStudioView';
import { VideoCollectionView } from './components/VideoCollectionView';
import { MusicPlayerView } from './components/MusicPlayerView';
import { StorageManagerView } from './components/StorageManagerView';
import { SettingsAndEmergencyView } from './components/SettingsAndEmergencyView';
import { PersistentAudioBar } from './components/PersistentAudioBar';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ApiError, apiFetch, setAuthToken } from './lib/api';
import { formatBytes, formatRelativeTime } from './lib/format';
import { idbSet } from './lib/indexedDb';
import {
  GAME_CATEGORIES,
  type CodeProject,
  type GameHistoryEntry,
  type GameItem,
  type GameProgress,
  type ImportedGameRecord,
  type MusicTrack,
  type NavSection,
  type PlaylistItem,
  type StorageOverview,
  type VideoItem,
} from './types/hub';

const PAGE_SIZE = 48;

class SectionErrorBoundary extends React.Component<
  { children: React.ReactNode; resetKey: string },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  componentDidCatch() {
    // Handled gracefully by fallback card
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="surface-panel rounded-2xl p-10 text-center space-y-3">
          <h2 className="text-lg font-semibold text-white">Something went wrong in this view</h2>
          <p className="text-sm text-zinc-400">Your saved games, videos, and music are unaffected.</p>
          <button
            onClick={() => this.setState({ hasError: false })}
            className="px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold"
          >
            Reload View
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [user, setUser] = useState<string | null>(null);
  const [emergencyBanner, setEmergencyBanner] = useState<string | null>(null);
  const [section, setSection] = useState<NavSection>('home');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [globalSearch, setGlobalSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Library state synced with SQLite backend
  const [favorites, setFavorites] = useState<string[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, GameProgress>>({});
  const [history, setHistory] = useState<GameHistoryEntry[]>([]);
  const [importedGames, setImportedGames] = useState<ImportedGameRecord[]>([]);
  const [codeProjects, setCodeProjects] = useState<CodeProject[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistItem[]>([]);
  const [storage, setStorage] = useState<StorageOverview | null>(null);

  // Modals & players
  const [activeGame, setActiveGame] = useState<GameItem | null>(null);
  const [showAddGame, setShowAddGame] = useState(false);

  // Background audio state
  const [audioQueue, setAudioQueue] = useState<MusicTrack[]>([]);
  const [currentTrack, setCurrentTrack] = useState<MusicTrack | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState(false);

  // Connectivity indicator
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const activeGameRef = useRef<GameItem | null>(null);
  activeGameRef.current = activeGame;
  const lastRefreshRef = useRef(0);
  const refreshInFlightRef = useRef(false);

  const refreshAll = useCallback(async () => {
    if (refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    try {
      const [gState, cProj, vList, mList, pList, st] = await Promise.all([
        apiFetch<{
          favorites: string[];
          progress: GameProgress[];
          history: GameHistoryEntry[];
          imported: ImportedGameRecord[];
        }>('/api/games/state'),
        apiFetch<{ projects: CodeProject[] }>('/api/code/projects'),
        apiFetch<{ videos: VideoItem[] }>('/api/videos'),
        apiFetch<{ tracks: MusicTrack[] }>('/api/music'),
        apiFetch<{ playlists: PlaylistItem[] }>('/api/playlists'),
        apiFetch<StorageOverview>('/api/storage'),
      ]);

      lastRefreshRef.current = Date.now();
      setFavorites(gState.favorites);
      const pm: Record<string, GameProgress> = {};
      gState.progress.forEach((p) => (pm[p.game_id] = p));
      setProgressMap(pm);
      setHistory(gState.history);
      setImportedGames(gState.imported);
      setCodeProjects(cProj.projects);
      setVideos(vList.videos);
      setTracks(mList.tracks);
      setPlaylists(pList.playlists);
      setStorage(st);

      // Mirror lightweight metadata snapshot to IndexedDB for instant offline view
      idbSet('snapshot', {
        favorites: gState.favorites,
        history: gState.history.slice(0, 30),
        updatedAt: Date.now(),
      }).catch(() => undefined);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthToken(null);
        setUser(null);
        setActiveGame(null);
        setCurrentTrack(null);
        setAudioPlaying(false);
      }
    } finally {
      refreshInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    refreshAll();
    const maybeRefresh = () => {
      if (activeGameRef.current) return;
      if (Date.now() - lastRefreshRef.current < 20000) return;
      refreshAll();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') maybeRefresh();
    };
    window.addEventListener('focus', maybeRefresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', maybeRefresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user, refreshAll]);

  const allGames = useMemo<GameItem[]>(() => {
    const customItems: GameItem[] = importedGames.map((g, idx) => ({
      id: g.id,
      index: 351 + idx,
      title: g.title,
      category: g.category,
      description: g.description,
      controls: 'Depends on imported HTML5 game',
      engine: 'imported_html5',
      accent: g.accent || '#E11D48',
      bgDark: '#16141a',
      motif: idx % 12,
      config: {},
      isImported: true,
      playUrl: g.playUrl,
      sizeBytes: g.size_bytes,
      createdAt: g.created_at,
    }));
    return [...customItems, ...BUILT_IN_GAMES];
  }, [importedGames]);

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  const filteredGames = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return allGames.filter((g) => {
      if (section === 'favorites' && !favoriteSet.has(g.id)) return false;
      if (selectedCategory !== 'All' && g.category !== selectedCategory) return false;
      if (q && !`${g.title} ${g.category} ${g.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allGames, section, selectedCategory, globalSearch, favoriteSet]);

  const recentlyPlayedGames = useMemo(() => {
    const list = Object.values(progressMap)
      .sort((a, b) => b.last_played_at - a.last_played_at)
      .map((p) => allGames.find((g) => g.id === p.game_id))
      .filter((g): g is GameItem => Boolean(g));
    return list;
  }, [progressMap, allGames]);

  const favoriteGames = useMemo(
    () => allGames.filter((g) => favoriteSet.has(g.id)),
    [allGames, favoriteSet]
  );

  const categoryCounts = useMemo(() => getCategoryCounts(), []);

  const handleToggleFavorite = async (gameId: string) => {
    const next = !favoriteSet.has(gameId);
    setFavorites((prev) => (next ? [gameId, ...prev] : prev.filter((id) => id !== gameId)));
    await apiFetch('/api/games/favorite', {
      method: 'POST',
      body: JSON.stringify({ gameId, favorite: next }),
    }).catch(() => undefined);
  };

  const handleSaveProgress = useCallback(
    async (game: GameItem, score: number, level: number, logHistory: boolean) => {
      await apiFetch('/api/games/progress', {
        method: 'POST',
        body: JSON.stringify({
          gameId: game.id,
          gameTitle: game.title,
          category: game.category,
          score,
          level,
          logHistory,
        }),
      }).catch(() => undefined);
      refreshAll();
    },
    [refreshAll]
  );

  const handleDeleteImported = async (gameId: string) => {
    await apiFetch(`/api/games/import/${encodeURIComponent(gameId)}`, { method: 'DELETE' });
    refreshAll();
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    setAuthToken(null);
    setUser(null);
    setActiveGame(null);
    setCurrentTrack(null);
    setAudioPlaying(false);
  };

  const handleSelectTrack = (track: MusicTrack, queue: MusicTrack[]) => {
    setAudioQueue(queue.length ? queue : [track]);
    setCurrentTrack(track);
    setAudioPlaying(true);
  };

  const handleNextTrack = () => {
    if (!audioQueue.length || !currentTrack) return;
    if (shuffle && audioQueue.length > 1) {
      const others = audioQueue.filter((t) => t.id !== currentTrack.id);
      setCurrentTrack(others[Math.floor(Math.random() * others.length)]);
      return;
    }
    const idx = audioQueue.findIndex((t) => t.id === currentTrack.id);
    setCurrentTrack(audioQueue[(idx + 1) % audioQueue.length]);
  };

  const handlePrevTrack = () => {
    if (!audioQueue.length || !currentTrack) return;
    const idx = audioQueue.findIndex((t) => t.id === currentTrack.id);
    setCurrentTrack(audioQueue[(idx - 1 + audioQueue.length) % audioQueue.length]);
  };

  // Authentication Gate
  if (!user) {
    return (
      <LoginView
        deletedMessage={emergencyBanner}
        onSuccess={(username) => {
          setEmergencyBanner(null);
          setUser(username);
        }}
      />
    );
  }

  const navItems: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }>; badge?: string; danger?: boolean }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'games', label: `All ${allGames.length} Games`, icon: Gamepad2 },
    { id: 'categories', label: 'Game Categories', icon: Grid3X3 },
    { id: 'favorites', label: 'My Favorites', icon: Heart, badge: favorites.length ? String(favorites.length) : undefined },
    { id: 'recent', label: 'Recently Played', icon: Clock },
    { id: 'code-studio', label: 'My Code Studio', icon: Code2 },
    { id: 'videos', label: 'My Videos', icon: Film, badge: videos.length ? String(videos.length) : undefined },
    { id: 'music', label: 'My Music', icon: Music, badge: tracks.length ? String(tracks.length) : undefined },
    { id: 'storage', label: 'Storage Manager', icon: HardDrive },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'emergency', label: 'Emergency Delete All', icon: AlertOctagon, danger: true },
  ];

  const renderGameCard = (game: GameItem) => {
    const isFav = favoriteSet.has(game.id);
    const prog = progressMap[game.id];
    return (
      <div key={game.id} className="surface-card rounded-xl overflow-hidden flex flex-col group">
        <button onClick={() => setActiveGame(game)} className="text-left block w-full relative overflow-hidden">
          <GameThumbnail game={game} className="aspect-[16/9] w-full group-hover:scale-[1.03] transition-transform duration-200" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
        </button>
        <div className="p-3.5 flex-1 flex flex-col">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-semibold text-white truncate">{game.title}</h3>
            <button
              onClick={() => handleToggleFavorite(game.id)}
              className={`shrink-0 p-1 rounded ${isFav ? 'text-rose-400' : 'text-zinc-500 hover:text-zinc-200'}`}
              title={isFav ? 'Remove favorite' : 'Add to favorites'}
            >
              <Heart className="w-3.5 h-3.5" fill={isFav ? 'currentColor' : 'none'} />
            </button>
          </div>
          <p className="text-[11px] text-zinc-400 mt-0.5 truncate">
            {game.category}
            {prog?.best_score ? ` · Best ${prog.best_score.toLocaleString()}` : ''}
          </p>
          <p className="text-xs text-zinc-500 mt-2 line-clamp-2 leading-relaxed">{game.description}</p>
          <div className="mt-auto pt-3 flex items-center gap-2">
            <button
              onClick={() => setActiveGame(game)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors"
            >
              <Play className="w-3 h-3 fill-white" />
              Play
            </button>
            {game.isImported && (
              <button
                onClick={() => handleDeleteImported(game.id)}
                className="p-2 rounded-lg bg-[#1c212b] hover:bg-rose-600/20 text-zinc-400 hover:text-rose-400 transition-colors"
                title="Remove added game"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#0B0D10] text-zinc-100 flex">
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0F1218] border-r border-white/6 flex flex-col transition-transform duration-200 lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-white/6 flex items-center justify-between shrink-0">
          <button
            onClick={() => { setSection('home'); setSidebarOpen(false); }}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="w-8 h-8 rounded-lg bg-rose-600 flex items-center justify-center font-display font-bold text-white text-base">
              L
            </div>
            <span className="font-display font-semibold text-white tracking-wide whitespace-nowrap">
              LENOVO HUB
            </span>
          </button>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden text-zinc-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setSection(item.id);
                  if (item.id === 'games') {
                    setSelectedCategory('All');
                    setVisibleCount(PAGE_SIZE);
                  }
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? item.danger
                      ? 'bg-rose-600/20 text-rose-300'
                      : 'bg-white/[0.08] text-white'
                    : item.danger
                    ? 'text-rose-400/90 hover:bg-rose-600/10 hover:text-rose-300'
                    : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && (
                  <span className="font-mono text-[11px] text-zinc-500 tabular-nums">{item.badge}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/6 space-y-2 shrink-0">
          <button
            onClick={() => setShowAddGame(true)}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add Game
          </button>
          <button
            onClick={handleLogout}
            className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 text-xs font-medium transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out ({user})
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main Content Area */}
      <div className={`flex-1 min-w-0 flex flex-col ${currentTrack ? 'pb-24' : ''}`}>
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-20 h-16 bg-[#0B0D10]/90 backdrop-blur-md border-b border-white/6 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 rounded-lg text-zinc-300 hover:bg-white/5">
              <Menu className="w-5 h-5" />
            </button>
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  if (section !== 'games' && section !== 'favorites' && e.target.value.trim()) {
                    setSection('games');
                    setSelectedCategory('All');
                  }
                }}
                placeholder="Search 350 games, categories, or added titles..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#12161e] border border-white/8 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-zinc-300 whitespace-nowrap">
              <WifiOff className="w-3.5 h-3.5 text-emerald-400" />
              {isOnline ? 'OFFLINE READY' : 'OFFLINE MODE'}
            </span>
            {storage && (
              <button
                onClick={() => setSection('storage')}
                className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono text-zinc-300 hover:text-white tabular-nums whitespace-nowrap"
              >
                <HardDrive className="w-3.5 h-3.5 text-zinc-400" />
                {formatBytes(storage.hubUsedBytes)} / {formatBytes(storage.targetCapacityBytes)}
              </button>
            )}
            <PWAInstallButton />
            <button
              onClick={() => setSection('settings')}
              className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1480px] w-full mx-auto space-y-8">
          <SectionErrorBoundary resetKey={section}>
          {/* ============ HOME DASHBOARD ============ */}
          {section === 'home' && (
            <>
              {/* Hero Spotlight */}
              <section className="relative rounded-2xl overflow-hidden border border-white/8 min-h-[280px] flex items-end p-6 sm:p-10">
                <img
                  src="/src/assets/images/hero_hub_banner_1798106298325.jpg"
                  alt="Lenovo Offline Entertainment Hub workstation"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0D10] via-[#0B0D10]/65 to-transparent" />
                <div className="relative z-10 max-w-2xl">
                  <p className="text-xs font-medium text-rose-400">Welcome back, {user}</p>
                  <h1 className="text-3xl sm:text-5xl font-bold text-white tracking-tight mt-1">
                    Lenovo Offline Entertainment Hub
                  </h1>
                  <p className="text-sm sm:text-base text-zinc-300 mt-3">
                    {allGames.length} playable offline games across 18 genres, a sandboxed code studio, local video and music libraries, and managed storage on your drive.
                  </p>
                  <div className="mt-6 flex flex-wrap gap-3">
                    <button
                      onClick={() => { setSection('games'); setSelectedCategory('All'); }}
                      className="px-6 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition-colors"
                    >
                      Browse {allGames.length} Games
                    </button>
                    <button
                      onClick={() => setShowAddGame(true)}
                      className="px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-sm font-medium backdrop-blur-sm transition-colors"
                    >
                      Add Game
                    </button>
                    <button
                      onClick={() => setSection('code-studio')}
                      className="px-5 py-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-sm font-medium backdrop-blur-sm transition-colors"
                    >
                      Open Code Studio
                    </button>
                  </div>
                </div>
              </section>

              {/* Featured Genre Spotlights */}
              <section className="space-y-4">
                <div className="flex items-end justify-between">
                  <h2 className="text-xl font-semibold text-white">Featured Collections</h2>
                  <button onClick={() => setSection('categories')} className="text-xs font-medium text-zinc-400 hover:text-white">
                    View all 18 categories
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {[
                    { title: 'Action & Tactical', cat: 'Action Games', img: '/src/assets/images/featured_action_1798106299559.jpg' },
                    { title: 'Motorsport & Drift', cat: 'Racing Games', img: '/src/assets/images/featured_racing_1798106300807.jpg' },
                    { title: 'Puzzle & Strategy', cat: 'Puzzle Games', img: '/src/assets/images/featured_puzzle_1798106300280.jpg' },
                    { title: 'Cricket & Football', cat: 'Cricket Games', img: '/src/assets/images/featured_sports_1798106299466.jpg' },
                  ].map((item) => (
                    <button
                      key={item.title}
                      onClick={() => {
                        setSelectedCategory(item.cat);
                        setVisibleCount(PAGE_SIZE);
                        setSection('games');
                      }}
                      className="group relative rounded-xl overflow-hidden aspect-[4/3] border border-white/8 text-left"
                    >
                      <img
                        src={item.img}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />
                      <div className="relative h-full p-4 flex flex-col justify-end">
                        <div className="text-base font-semibold text-white">{item.title}</div>
                        <div className="text-xs text-zinc-300 mt-0.5">{item.cat}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              {/* Featured Playable Picks */}
              <section className="space-y-4">
                <div className="flex items-end justify-between">
                  <h2 className="text-xl font-semibold text-white">
                    {recentlyPlayedGames.length > 0 ? 'Recently Played' : 'Featured Offline Games'}
                  </h2>
                  <button onClick={() => setSection('games')} className="text-xs font-medium text-zinc-400 hover:text-white">
                    See all {allGames.length} games
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {(recentlyPlayedGames.length > 0 ? recentlyPlayedGames : allGames.slice(0, 8)).slice(0, 8).map(renderGameCard)}
                </div>
              </section>

              {/* Favorites */}
              {favoriteGames.length > 0 && (
                <section className="space-y-4">
                  <h2 className="text-xl font-semibold text-white">Your Favorites</h2>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {favoriteGames.slice(0, 4).map(renderGameCard)}
                  </div>
                </section>
              )}

              {/* Library Overview Strip */}
              <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <button onClick={() => setSection('videos')} className="surface-card rounded-xl p-5 text-left">
                  <div className="text-xs text-zinc-400">My Video Collection</div>
                  <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1">{videos.length}</div>
                  <div className="text-xs text-zinc-500 mt-1">Local videos & lectures</div>
                </button>
                <button onClick={() => setSection('music')} className="surface-card rounded-xl p-5 text-left">
                  <div className="text-xs text-zinc-400">My Music Player</div>
                  <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1">{tracks.length}</div>
                  <div className="text-xs text-zinc-500 mt-1">Stored audio tracks</div>
                </button>
                <button onClick={() => setSection('code-studio')} className="surface-card rounded-xl p-5 text-left">
                  <div className="text-xs text-zinc-400">Saved Code Projects</div>
                  <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1">{codeProjects.length}</div>
                  <div className="text-xs text-zinc-500 mt-1">HTML, JS, Python, C, C++</div>
                </button>
                <button onClick={() => setSection('storage')} className="surface-card rounded-xl p-5 text-left">
                  <div className="text-xs text-zinc-400">Managed Storage</div>
                  <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1">
                    {storage ? formatBytes(storage.hubUsedBytes) : '—'}
                  </div>
                  <div className="text-xs text-zinc-500 mt-1 tabular-nums">
                    {storage ? `of ${formatBytes(storage.targetCapacityBytes)} budget` : 'Calculating...'}
                  </div>
                </button>
              </section>
            </>
          )}

          {/* ============ ALL 350 GAMES / FAVORITES ============ */}
          {(section === 'games' || section === 'favorites') && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold text-white">
                    {section === 'favorites' ? 'My Favorite Games' : `${selectedCategory === 'All' ? `All ${allGames.length} Offline Games` : selectedCategory}`}
                  </h1>
                  <p className="text-sm text-zinc-400 mt-1 tabular-nums">
                    Showing {Math.min(visibleCount, filteredGames.length)} of {filteredGames.length} playable titles
                    {importedGames.length > 0 ? ` · ${importedGames.length} custom added` : ''}
                  </p>
                </div>
                <button
                  onClick={() => setShowAddGame(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  Add Game
                </button>
              </div>

              {/* Category Filter Strip */}
              <div className="flex gap-1.5 overflow-x-auto pb-2">
                <button
                  onClick={() => { setSelectedCategory('All'); setVisibleCount(PAGE_SIZE); }}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    selectedCategory === 'All' ? 'bg-rose-600 text-white' : 'bg-[#151921] text-zinc-300 hover:bg-[#1f2430]'
                  }`}
                >
                  All ({allGames.length})
                </button>
                {GAME_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => { setSelectedCategory(cat); setVisibleCount(PAGE_SIZE); }}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      selectedCategory === cat ? 'bg-rose-600 text-white' : 'bg-[#151921] text-zinc-300 hover:bg-[#1f2430]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {filteredGames.length === 0 ? (
                <div className="surface-panel rounded-2xl p-12 text-center">
                  <Gamepad2 className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
                  <h3 className="text-base font-medium text-white">No matching games</h3>
                  <p className="text-sm text-zinc-400 mt-1">
                    {section === 'favorites'
                      ? 'Click the heart icon on any game to save it to your favorites.'
                      : 'Try clearing your search filter or adding a custom HTML5 game.'}
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {filteredGames.slice(0, visibleCount).map(renderGameCard)}
                  </div>
                  {visibleCount < filteredGames.length && (
                    <div className="flex justify-center gap-3 pt-2">
                      <button
                        onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                        className="px-6 py-2.5 rounded-lg bg-[#1a1f29] hover:bg-[#242b38] text-zinc-100 text-sm font-medium border border-white/10"
                      >
                        Load More ({filteredGames.length - visibleCount} remaining)
                      </button>
                      <button
                        onClick={() => setVisibleCount(filteredGames.length)}
                        className="px-5 py-2.5 rounded-lg text-zinc-400 hover:text-white text-sm"
                      >
                        Show All {filteredGames.length}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ============ GAME CATEGORIES ============ */}
          {section === 'categories' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-semibold text-white">Game Categories</h1>
                <p className="text-sm text-zinc-400 mt-1">18 curated genres totaling {allGames.length} playable offline games.</p>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {categoryCounts.map((c) => {
                  const customInCat = importedGames.filter((g) => g.category === c.category).length;
                  return (
                    <button
                      key={c.category}
                      onClick={() => {
                        setSelectedCategory(c.category);
                        setVisibleCount(PAGE_SIZE);
                        setSection('games');
                      }}
                      className="surface-card rounded-xl p-5 flex items-center justify-between text-left"
                    >
                      <div>
                        <div className="text-base font-semibold text-white">{c.category}</div>
                        <div className="text-xs text-zinc-400 mt-1 tabular-nums">
                          {c.count + customInCat} playable games
                        </div>
                      </div>
                      <span
                        className="w-3 h-10 rounded-full shrink-0"
                        style={{ backgroundColor: c.accent }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ============ RECENTLY PLAYED & HISTORY ============ */}
          {section === 'recent' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-semibold text-white">Recently Played & History</h1>
                <p className="text-sm text-zinc-400 mt-1">Continue your latest sessions and review recorded scores.</p>
              </div>

              {recentlyPlayedGames.length === 0 ? (
                <div className="surface-panel rounded-2xl p-12 text-center">
                  <Clock className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
                  <h3 className="text-base font-medium text-white">No play history yet</h3>
                  <p className="text-sm text-zinc-400 mt-1">Launch any game to begin tracking scores and progress locally.</p>
                </div>
              ) : (
                <>
                  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {recentlyPlayedGames.slice(0, 8).map(renderGameCard)}
                  </div>

                  {history.length > 0 && (
                    <div className="surface-panel rounded-2xl overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-white/5 text-xs text-zinc-400">
                          <tr>
                            <th className="py-3 px-4 font-medium">Game</th>
                            <th className="py-3 px-4 font-medium">Category</th>
                            <th className="py-3 px-4 font-medium text-right">Score</th>
                            <th className="py-3 px-4 font-medium text-right">Played</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {history.slice(0, 30).map((h) => (
                            <tr key={h.id} className="hover:bg-white/[0.02]">
                              <td className="py-2.5 px-4 font-medium text-white">{h.game_title}</td>
                              <td className="py-2.5 px-4 text-xs text-zinc-400">{h.category}</td>
                              <td className="py-2.5 px-4 text-right font-mono text-xs text-zinc-200 tabular-nums">
                                {h.score.toLocaleString()}
                              </td>
                              <td className="py-2.5 px-4 text-right text-xs text-zinc-500">
                                {formatRelativeTime(h.played_at)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ============ CODE STUDIO ============ */}
          {section === 'code-studio' && (
            <CodeStudioView
              projects={codeProjects}
              onProjectsChange={refreshAll}
              onGamePublished={() => refreshAll()}
            />
          )}

          {/* ============ VIDEOS ============ */}
          {section === 'videos' && (
            <VideoCollectionView videos={videos} playlists={playlists} onRefresh={refreshAll} />
          )}

          {/* ============ MUSIC ============ */}
          {section === 'music' && (
            <MusicPlayerView
              tracks={tracks}
              playlists={playlists}
              currentTrack={currentTrack}
              isPlaying={audioPlaying}
              onSelectTrack={handleSelectTrack}
              onTogglePlay={() => setAudioPlaying((p) => !p)}
              onTrackDeleted={(trackId) => {
                setAudioQueue((q) => q.filter((t) => t.id !== trackId));
                if (currentTrack?.id === trackId) {
                  setAudioPlaying(false);
                  setCurrentTrack(null);
                }
              }}
              onRefresh={refreshAll}
            />
          )}

          {/* ============ STORAGE MANAGER ============ */}
          {section === 'storage' && <StorageManagerView storage={storage} onRefresh={refreshAll} />}

          {/* ============ SETTINGS & EMERGENCY ============ */}
          {(section === 'settings' || section === 'emergency') && (
            <SettingsAndEmergencyView
              username={user}
              onlyEmergency={section === 'emergency'}
              onEmergencyComplete={(summary) => {
                setAuthToken(null);
                setUser(null);
                setActiveGame(null);
                setCurrentTrack(null);
                setAudioPlaying(false);
                setEmergencyBanner(summary);
              }}
            />
          )}
          </SectionErrorBoundary>
        </main>
      </div>

      {/* Persistent Background Music Player */}
      {currentTrack && (
        <PersistentAudioBar
          track={currentTrack}
          isPlaying={audioPlaying}
          shuffle={shuffle}
          repeat={repeat}
          onTogglePlay={() => setAudioPlaying((p) => !p)}
          onNext={handleNextTrack}
          onPrev={handlePrevTrack}
          onToggleShuffle={() => setShuffle((s) => !s)}
          onToggleRepeat={() => setRepeat((r) => !r)}
          onTrackEnded={handleNextTrack}
          onClose={() => {
            setAudioPlaying(false);
            setCurrentTrack(null);
          }}
        />
      )}

      {/* Game Player Modal */}
      {activeGame && (
        <GamePlayerModal
          game={activeGame}
          progress={progressMap[activeGame.id]}
          isFavorite={favoriteSet.has(activeGame.id)}
          onToggleFavorite={handleToggleFavorite}
          onSaveProgress={handleSaveProgress}
          onClose={() => setActiveGame(null)}
        />
      )}

      {/* Add Game Modal */}
      {showAddGame && (
        <AddGameModal
          onClose={() => setShowAddGame(false)}
          onAdded={() => refreshAll()}
        />
      )}
    </div>
  );
}
