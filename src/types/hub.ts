export type NavSection =
  | 'home'
  | 'games'
  | 'categories'
  | 'favorites'
  | 'recent'
  | 'code-studio'
  | 'videos'
  | 'music'
  | 'storage'
  | 'settings'
  | 'emergency';

export const GAME_CATEGORIES = [
  'Action Games',
  'Adventure Games',
  'Racing Games',
  'Car Games',
  'Bike Games',
  'Shooting Games',
  'Puzzle Games',
  'Brain Games',
  'Strategy Games',
  'Sports Games',
  'Cricket Games',
  'Football Games',
  'Arcade Games',
  'Horror Games',
  'Survival Games',
  'Simulation Games',
  'Educational Games',
  'Classic Games',
] as const;

export type GameCategory = (typeof GAME_CATEGORIES)[number];

export type GameEngineType =
  | 'arena_shooter'
  | 'side_action'
  | 'grid_runner'
  | 'bike_stunt'
  | 'drift_circuit'
  | 'tile_match'
  | 'sliding_merge'
  | 'maze_escape'
  | 'memory_matrix'
  | 'logic_quiz'
  | 'tower_defense'
  | 'board_strategy'
  | 'cricket_master'
  | 'football_striker'
  | 'sports_rally'
  | 'brick_breaker'
  | 'snake_nibbler'
  | 'asteroid_vector'
  | 'survival_arena'
  | 'city_sim'
  | 'imported_html5';

export interface GameConfig {
  speed?: number;
  difficulty?: 1 | 2 | 3;
  theme?: 'crimson' | 'amber' | 'emerald' | 'slate' | 'copper' | 'indigo' | 'teal' | 'rose' | 'ochre' | 'cobalt';
  variant?: number;
  fogRadius?: number;
  gridSize?: number;
  topic?: 'math' | 'science' | 'space' | 'coding' | 'history' | 'geography' | 'words' | 'logic';
  sportMode?: 'hockey' | 'tennis' | 'pingpong' | 'badminton' | 'squash' | 'volleyball';
  boardMode?: 'connect4' | 'tictactoe' | 'reversi';
  overs?: number;
  shots?: number;
  simTheme?: 'city' | 'farm' | 'cafe' | 'space' | 'factory' | 'kingdom' | 'harbor' | 'studio';
  wrapWalls?: boolean;
  fireMode?: 'rapid' | 'spread' | 'burst' | 'laser' | 'twin';
  targetScore?: number;
  seed?: number;
}

export interface GameItem {
  id: string;
  index: number;
  title: string;
  category: GameCategory | string;
  description: string;
  controls: string;
  engine: GameEngineType;
  accent: string;
  bgDark: string;
  motif: number;
  config: GameConfig;
  isImported?: boolean;
  playUrl?: string;
  sizeBytes?: number;
  createdAt?: number;
}

export interface GameProgress {
  game_id: string;
  best_score: number;
  last_score: number;
  level: number;
  play_count: number;
  saved_state: string | null;
  last_played_at: number;
}

export interface GameHistoryEntry {
  id: string;
  game_id: string;
  game_title: string;
  category: string;
  score: number;
  played_at: number;
}

export interface ImportedGameRecord {
  id: string;
  title: string;
  category: string;
  description: string;
  file_name: string;
  size_bytes: number;
  accent: string;
  created_at: number;
  updated_at: number;
  playUrl: string;
}

export interface CodeRuntimeInfo {
  id: 'html' | 'css' | 'javascript' | 'python' | 'c' | 'cpp';
  label: string;
  available: boolean;
  mode: 'browser-sandbox' | 'local-runtime';
  version: string;
  note: string;
}

export interface CodeProject {
  id: string;
  title: string;
  language: 'html' | 'css' | 'javascript' | 'python' | 'c' | 'cpp';
  code: string;
  description: string;
  size_bytes: number;
  created_at: number;
  updated_at: number;
}

export interface VideoItem {
  id: string;
  title: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  duration_sec: number;
  last_position_sec: number;
  folder: string;
  playlist: string;
  favorite: boolean;
  thumbnail_data: string | null;
  created_at: number;
  last_watched_at: number | null;
  streamUrl: string;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  duration_sec: number;
  last_position_sec: number;
  playlist: string;
  favorite: boolean;
  cover_data: string | null;
  play_count: number;
  created_at: number;
  last_played_at: number | null;
  streamUrl: string;
}

export interface PlaylistItem {
  id: string;
  name: string;
  media_type: 'video' | 'music';
  created_at: number;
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
  categories: Record<
    'games' | 'imported_games' | 'videos' | 'music' | 'code_projects' | 'thumbnails' | 'db' | 'settings',
    { label: string; bytes: number; fileCount: number }
  >;
}
