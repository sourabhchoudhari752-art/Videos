import {
  GAME_CATEGORIES,
  type GameCategory,
  type GameConfig,
  type GameEngineType,
  type GameItem,
} from '../types/hub';

interface CategoryBlueprint {
  category: GameCategory;
  count: number;
  engines: GameEngineType[];
  accents: string[];
  bgs: string[];
  prefixes: string[];
  nouns: string[];
  descTemplate: string[];
  controlsMap: Partial<Record<GameEngineType, string>>;
  themes: NonNullable<GameConfig['theme']>[];
}

const BLUEPRINTS: CategoryBlueprint[] = [
  {
    category: 'Action Games',
    count: 20,
    engines: ['side_action', 'arena_shooter', 'survival_arena'],
    accents: ['#E11D48', '#F97316', '#EF4444', '#DC2626'],
    bgs: ['#191216', '#1B1412', '#17131A', '#1A1114'],
    prefixes: ['Iron', 'Shadow', 'Apex', 'Steel', 'Volt', 'Strike', 'Pulse', 'Crimson', 'Rogue', 'Titan', 'Vanguard', 'Blaze', 'Phantom', 'Obsidian', 'Breach', 'Shock', 'Vector', 'Storm', 'Zero', 'Razor'],
    nouns: ['Runner', 'Breach', 'Protocol', 'Vanguard', 'Outpost', 'Dash', 'Ascent', 'Gauntlet', 'Assault', 'Sector', 'Edge', 'Drift', 'Breaker', 'Strike', 'Front', 'Surge', 'Core', 'Blade', 'Unit', 'Zone'],
    descTemplate: [
      'High-tempo reflex combat with dynamic enemy waves, dash evasion, and escalating stage speeds.',
      'Fast kinetic run-and-dodge action across armored stages with pickups and combo multipliers.',
      'Tight arena combat testing reaction speed, target prioritization, and shield timing.',
    ],
    controlsMap: {
      side_action: 'Space / Up / W to jump (double jump), Shift / Right to dash',
      arena_shooter: 'WASD / Arrows to move, Mouse to aim & shoot (auto-fire supported)',
      survival_arena: 'WASD / Arrows to move, auto-targeting weapon, pick upgrades on level up',
    },
    themes: ['crimson', 'copper', 'amber', 'slate'],
  },
  {
    category: 'Adventure Games',
    count: 20,
    engines: ['maze_escape', 'side_action', 'city_sim'],
    accents: ['#10B981', '#14B8A6', '#D97706', '#059669'],
    bgs: ['#101916', '#10181A', '#191611', '#121815'],
    prefixes: ['Lost', 'Ancient', 'Emerald', 'Sunken', 'Amber', 'Mist', 'Atlas', 'Hidden', 'Crystal', 'Echo', 'Wild', 'Sunlit', 'Cedar', 'Nomad', 'Fjord', 'Relic', 'Canyon', 'Ruins', 'Compass', 'Voyage'],
    nouns: ['Labyrinth', 'Temple', 'Pass', 'Sanctum', 'Trail', 'Isles', 'Vault', 'Crossing', 'Hollow', 'Odyssey', 'Frontier', 'Key', 'Expedition', 'Peak', 'Ridge', 'Chronicle', 'Grove', 'Citadel', 'Arch', 'Quest'],
    descTemplate: [
      'Navigate winding offline labyrinths, unlock sealed doors with keys, and outpace patrolling sentinels.',
      'Explore atmospheric frontiers filled with hidden relics, perilous gaps, and milestone rewards.',
      'Chart your expedition carefully by balancing supplies, discoveries, and route upgrades.',
    ],
    controlsMap: {
      maze_escape: 'WASD / Arrows to move, Shift to sprint, collect keys & reach exit',
      side_action: 'Space / Up to jump, collect glowing relics, avoid hazards',
      city_sim: 'Click cards to gather resources, expand camp, and complete expedition milestones',
    },
    themes: ['emerald', 'teal', 'amber', 'ochre'],
  },
  {
    category: 'Racing Games',
    count: 20,
    engines: ['grid_runner', 'drift_circuit'],
    accents: ['#E11D48', '#F59E0B', '#3B82F6', '#EF4444'],
    bgs: ['#151218', '#171510', '#11151E', '#181214'],
    prefixes: ['Apex', 'Midnight', 'Turbo', 'Nitro', 'Velocity', 'Grand', 'Tarmac', 'Circuit', 'Overdrive', 'Asphalt', 'Slipstream', 'Redline', 'Monza', 'Horizon', 'Flash', 'Burnout', 'Thunder', 'Track', 'Pace', 'Vector'],
    nouns: ['GP', 'Sprint', 'Rush', 'Rivals', 'League', 'Cup', 'Trials', 'Masters', 'Line', 'Rally', 'Challenge', 'Tour', 'Dash', 'Series', 'Velocity', 'Showdown', 'Pace', 'Lap', 'Pro', 'Heat'],
    descTemplate: [
      'Full-throttle multi-lane highway racing with traffic weaving, nitro boosts, and checkpoint multipliers.',
      'Precision top-down lap circuit racer featuring drift momentum, tire trails, and rival ghosts.',
    ],
    controlsMap: {
      grid_runner: 'Left / Right (A / D) to steer lanes, Space / Up for Nitro Boost',
      drift_circuit: 'WASD / Arrows to accelerate, brake, and drift through checkpoints',
    },
    themes: ['crimson', 'cobalt', 'amber', 'slate'],
  },
  {
    category: 'Car Games',
    count: 19,
    engines: ['drift_circuit', 'grid_runner'],
    accents: ['#F97316', '#E11D48', '#0EA5E9', '#EAB308'],
    bgs: ['#191411', '#171215', '#10161D', '#181710'],
    prefixes: ['Street', 'Drift', 'Coupe', 'GT', 'Rally', 'Torque', 'Garage', 'Sedan', 'Canyon', 'Autobahn', 'Metro', 'Cruiser', 'Muscle', 'Evo', 'Tuner', 'Clutch', 'V8', 'Harbor', 'Highway'],
    nouns: ['Drifter', 'Club', 'Pursuit', 'Run', 'Drive', 'Kings', 'Tour', 'Zone', 'Express', 'Spec', 'Legend', 'Test', 'Line', 'Escort', 'Loop', 'Racer', 'Fever', 'Shift', 'Mania'],
    descTemplate: [
      'Master controlled oversteer around tight apexes while chaining drift multipliers across timed laps.',
      'Dodge dense city traffic in tuned street machines with responsive braking and turbo bursts.',
    ],
    controlsMap: {
      drift_circuit: 'WASD / Arrows to steer and throttle, hit every checkpoint gate',
      grid_runner: 'Left / Right (A / D) to change lanes, Space for Turbo Surge',
    },
    themes: ['copper', 'crimson', 'cobalt', 'amber'],
  },
  {
    category: 'Bike Games',
    count: 19,
    engines: ['bike_stunt', 'grid_runner'],
    accents: ['#F59E0B', '#EF4444', '#10B981', '#F97316'],
    bgs: ['#1A1510', '#181212', '#101814', '#1A1310'],
    prefixes: ['Moto', 'Dirt', 'Trail', 'Wheelie', 'Stunt', 'Enduro', 'Nitro', 'Hill', 'Ridge', 'Gravel', 'Turbo', 'Cross', 'Canyon', 'Throttle', 'Superbike', 'FMX', 'Apex', 'Dune', 'Torque'],
    nouns: ['Trials', 'Rider', 'Cross', 'Jump', 'Pro', 'Mania', 'Climb', 'Sprint', 'Racer', 'Dash', 'Challenge', 'Rush', 'Arena', 'Track', 'Flip', 'Tour', 'League', 'Run', 'Zone'],
    descTemplate: [
      'Balance pitch angle over steep motocross hills, stick smooth landings, and chain mid-air flips.',
      'High-speed lane-splitting motorcycle dash with tight gaps and blazing top-speed stretches.',
    ],
    controlsMap: {
      bike_stunt: 'Right / W to throttle, Left / S to brake, A / D (Arrows) to lean & flip',
      grid_runner: 'Left / Right (A / D) to weave lanes, Space for Nitro Boost',
    },
    themes: ['amber', 'crimson', 'emerald', 'copper'],
  },
  {
    category: 'Shooting Games',
    count: 20,
    engines: ['arena_shooter', 'asteroid_vector', 'survival_arena'],
    accents: ['#EF4444', '#F97316', '#38BDF8', '#E11D48'],
    bgs: ['#191112', '#191410', '#0F161D', '#181116'],
    prefixes: ['Strike', 'Orbital', 'Vector', 'Iron', 'Pulse', 'Sniper', 'Delta', 'Star', 'Turret', 'Plasma', 'Rail', 'Barrage', 'Cipher', 'Nova', 'Recon', 'Flak', 'Sentry', 'Omega', 'Rapid', 'Caliber'],
    nouns: ['Ops', 'Vanguard', 'Blaster', 'Defense', 'Range', 'Squad', 'Zone', 'Assault', 'Vector', 'Hunter', 'Watch', 'Grid', 'Breaker', 'Storm', 'Front', 'Protocol', 'Zero', 'Point', 'Wing', 'Force'],
    descTemplate: [
      'Crisp precision shooting arena with distinct weapon fire modes, shields, and armored boss waves.',
      'Inertial space vector combat against splitting asteroids and incoming rogue drones.',
    ],
    controlsMap: {
      arena_shooter: 'WASD / Arrows to move, Mouse to aim & fire (Space toggles auto-fire)',
      asteroid_vector: 'Left / Right to rotate, Up to thrust, Space to fire, Shift to jump',
      survival_arena: 'WASD / Arrows to kite waves, auto-aim weapons, select level-up upgrades',
    },
    themes: ['crimson', 'copper', 'cobalt', 'slate'],
  },
  {
    category: 'Puzzle Games',
    count: 20,
    engines: ['tile_match', 'sliding_merge', 'maze_escape'],
    accents: ['#F59E0B', '#6366F1', '#14B8A6', '#EC4899'],
    bgs: ['#171510', '#12131E', '#101818', '#1A1217'],
    prefixes: ['Prism', 'Mosaic', 'Cube', 'Amber', 'Relic', 'Quartz', 'Glyph', 'Tile', 'Grid', 'Shift', 'Arc', 'Facet', 'Zen', 'Mirror', 'Vault', 'Alloy', 'Hex', 'Logic', 'Opal', 'Keystone'],
    nouns: ['Match', 'Cascade', 'Merge', 'Craft', 'Matrix', 'Flow', 'Lock', 'Puzzle', 'Stack', 'Switch', 'Fold', 'Chamber', 'Link', 'Lab', 'Quest', 'Blocks', 'Forge', 'Code', 'Board', 'Series'],
    descTemplate: [
      'Swap adjacent tiles to ignite combo cascades, clear board targets, and beat limited move counters.',
      'Merge matching numbered tiles across a sleek board to chase high-tier milestone values.',
    ],
    controlsMap: {
      tile_match: 'Click two adjacent tiles to swap and match 3 or more',
      sliding_merge: 'Arrow keys / WASD / swipe buttons to slide and merge matching tiles',
      maze_escape: 'WASD / Arrows to solve path, gather keys, and reach the vault exit',
    },
    themes: ['amber', 'indigo', 'teal', 'rose'],
  },
  {
    category: 'Brain Games',
    count: 20,
    engines: ['memory_matrix', 'sliding_merge', 'logic_quiz'],
    accents: ['#6366F1', '#14B8A6', '#F59E0B', '#8B5CF6'],
    bgs: ['#13131E', '#101819', '#191610', '#15121F'],
    prefixes: ['Mind', 'Cortex', 'Neuron', 'Focus', 'Recall', 'Synapse', 'Prime', 'Logic', 'Cipher', 'Pattern', 'Axiom', 'Pulse', 'Index', 'Vector', 'Sigma', 'Clarity', 'Sharp', 'Think', 'Ratio', 'Echo'],
    nouns: ['Grid', 'Sprint', 'Drill', 'Trainer', 'Lab', 'Matrix', 'Check', 'Vault', 'Test', 'Flow', 'Chain', 'Peak', 'Loop', 'Duel', 'Match', 'Craft', 'Spark', 'Edge', 'Mind', 'Pro'],
    descTemplate: [
      'Challenge short-term recall and spatial speed with escalating card & pattern grids.',
      'Rapid mental arithmetic, deduction, and pattern logic rounds with streak multipliers.',
    ],
    controlsMap: {
      memory_matrix: 'Click tiles to reveal matching pairs before moves run out',
      sliding_merge: 'Arrow keys / WASD to slide and merge matching values',
      logic_quiz: 'Click answer options or press keys 1–4 before the timer expires',
    },
    themes: ['indigo', 'teal', 'amber', 'slate'],
  },
  {
    category: 'Strategy Games',
    count: 19,
    engines: ['tower_defense', 'board_strategy', 'city_sim'],
    accents: ['#3B82F6', '#D97706', '#10B981', '#E11D48'],
    bgs: ['#10151E', '#181510', '#101915', '#191214'],
    prefixes: ['Bastion', 'Citadel', 'Iron', 'Crown', 'Frontline', 'Hex', 'Atlas', 'Tactics', 'Command', 'Empire', 'Guard', 'Line', 'Fort', 'Outpost', 'Siege', 'Sector', 'Bridge', 'Marshal', 'Guild', 'Dominion'],
    nouns: ['Defense', 'Watch', 'Grid', 'Protocol', 'Conflict', 'Board', 'Campaign', 'Wall', 'Keep', 'Hold', 'Order', 'Plan', 'Front', 'Strike', 'Core', 'Command', 'Realm', 'March', 'Shield', 'Ops'],
    descTemplate: [
      'Deploy Cannon, Frost, and Laser turrets along winding corridors to halt armored enemy waves.',
      'Outsmart an adaptive offline AI bot across classic turn-based tactical grid battles.',
      'Allocate resources and upgrade production chains to survive escalating strategic events.',
    ],
    controlsMap: {
      tower_defense: 'Select tower type, click buildable grid tile to place, hit Next Wave',
      board_strategy: 'Click any open column or cell to make your move against the AI',
      city_sim: 'Click action cards to expand infrastructure and balance core meters',
    },
    themes: ['cobalt', 'amber', 'emerald', 'crimson'],
  },
  {
    category: 'Sports Games',
    count: 19,
    engines: ['sports_rally', 'football_striker', 'cricket_master'],
    accents: ['#10B981', '#3B82F6', '#F59E0B', '#EF4444'],
    bgs: ['#101916', '#10151E', '#181510', '#181213'],
    prefixes: ['Pro', 'Arena', 'Court', 'Metro', 'Summit', 'Olympic', 'Apex', 'Grand', 'Golden', 'Club', 'Prime', 'Velocity', 'Turbo', 'Classic', 'Night', 'Champs', 'All-Star', 'Indoor', 'Cup'],
    nouns: ['Tennis', 'Hockey', 'Rally', 'PingPong', 'Badminton', 'Squash', 'Court', 'Volley', 'Masters', 'Open', 'Clash', 'Tour', 'League', 'Duel', 'Cup', 'Series', 'Derby', 'Arena', 'Slam'],
    descTemplate: [
      'Fast physics court rally featuring spin deflections, smart AI positioning, and tournament points.',
      'Precision target shots and dynamic timing mechanics inside floodlit offline stadiums.',
    ],
    controlsMap: {
      sports_rally: 'Move Mouse or Up/Down (W/S) to control paddle & angle shots',
      football_striker: 'Move Mouse to aim, click & hold/release to curve your kick',
      cricket_master: 'Press Space or click swing button at the right timing window',
    },
    themes: ['emerald', 'cobalt', 'amber', 'crimson'],
  },
  {
    category: 'Cricket Games',
    count: 19,
    engines: ['cricket_master'],
    accents: ['#10B981', '#F59E0B', '#0EA5E9', '#E11D48'],
    bgs: ['#0E1A15', '#17150F', '#0F161E', '#191114'],
    prefixes: ['Super', 'Test', 'T20', 'Gully', 'Pavilion', 'Boundary', 'Sixer', 'Pitch', 'Yorker', 'Powerplay', 'Premier', 'Floodlight', 'Ashes', 'Spin', 'Bouncer', 'Derby', 'Striker', 'Wicket', 'Stadium'],
    nouns: ['Cricket', 'Chase', 'Overs', 'Sixes', 'League', 'Bash', 'Cup', 'Masters', 'Classic', 'Showdown', 'Knockout', 'Series', 'Match', 'Open', 'Trophy', 'Pro', 'Arena', 'XI', 'Finals'],
    descTemplate: [
      'Read fast seamers, yorkers, and turners from the bowler and time your Loft, Drive, or Cut for boundaries.',
      'Chase down tense offline target totals over limited overs with realistic run-rate pressure.',
    ],
    controlsMap: {
      cricket_master: 'Choose shot (Drive / Loft / Cut), press Space or click Swing to time the ball',
    },
    themes: ['emerald', 'amber', 'cobalt', 'crimson'],
  },
  {
    category: 'Football Games',
    count: 19,
    engines: ['football_striker', 'sports_rally'],
    accents: ['#10B981', '#3B82F6', '#E11D48', '#F59E0B'],
    bgs: ['#0E1914', '#10151E', '#181114', '#171510'],
    prefixes: ['Penalty', 'Striker', 'FreeKick', 'Golden', 'Derby', 'Night', 'Cup', 'Club', 'League', 'Apex', 'Crossbar', 'TopBin', 'Midfield', 'Pitch', 'Keeper', 'Shootout', 'Euro', 'World', 'Elite'],
    nouns: ['Cup', 'Finals', 'Kick', 'Pro', 'Arena', 'Match', 'Clash', 'Stars', 'Goals', 'Tour', 'Challenge', 'Derby', 'League', 'Series', 'Strike', 'Shootout', 'Master', 'XI', 'Open'],
    descTemplate: [
      'Beat diving goalkeepers and defender walls with precision aimed penalties and curved free kicks.',
      'Fast two-goal arcade pitch showdown combining deflection angles and quick reflexes.',
    ],
    controlsMap: {
      football_striker: 'Move cursor inside goal frame to aim, click to strike with curve',
      sports_rally: 'Move paddle with Mouse or W/S keys to deflect and score',
    },
    themes: ['emerald', 'cobalt', 'crimson', 'amber'],
  },
  {
    category: 'Arcade Games',
    count: 20,
    engines: ['brick_breaker', 'snake_nibbler', 'asteroid_vector'],
    accents: ['#F97316', '#E11D48', '#14B8A6', '#EAB308'],
    bgs: ['#1A1310', '#181115', '#101918', '#19170F'],
    prefixes: ['Retro', 'Pulse', 'Star', 'Prism', 'Hyper', 'Comet', 'Bit', 'Pixel', 'Brick', 'Vector', 'Astro', 'Coil', 'Spark', 'Turbo', 'Nova', 'Glow', 'Flip', 'Snap', 'Warp', 'Arcade'],
    nouns: ['Breaker', 'Serpent', 'Blaster', 'Bounce', 'Dash', 'Core', 'Sweep', 'Mania', 'Storm', 'Run', 'Drop', 'Blocks', 'Pulse', 'Field', 'Orbit', 'Jam', 'Rush', 'Zone', 'Pop', 'Classic'],
    descTemplate: [
      'Shatter reinforced brick patterns with multi-ball drops, wide paddles, and escalating ball speed.',
      'Guide your high-speed nibbler through golden pickups and tight obstacle walls.',
      'Pure inertial arcade dodging and splitting asteroid waves for endless high-score chasing.',
    ],
    controlsMap: {
      brick_breaker: 'Mouse or Left/Right (A/D) to move paddle, Space to launch',
      snake_nibbler: 'WASD / Arrows to steer and eat pickups without crashing',
      asteroid_vector: 'Left/Right rotate, Up thrust, Space fire',
    },
    themes: ['copper', 'crimson', 'teal', 'amber'],
  },
  {
    category: 'Horror Games',
    count: 19,
    engines: ['maze_escape', 'survival_arena'],
    accents: ['#DC2626', '#991B1B', '#71717A', '#B91C1C'],
    bgs: ['#0D0B0C', '#110C0E', '#0D0E10', '#100A0A'],
    prefixes: ['Blackout', 'Hollow', 'Asylum', 'Cinder', 'Dread', 'Whisper', 'Basement', 'Signal', 'Crypt', 'Bleak', 'Marrow', 'Nightmare', 'Ward', 'Lantern', 'Corridor', 'Static', 'Forsaken', 'Silent', 'Cellar'],
    nouns: ['Echo', 'Watch', 'Floor', 'Escape', 'Key', 'Stalker', 'Shift', 'Gate', 'Passage', 'Room', 'Trail', 'Dark', 'Mist', 'Depths', 'Vault', 'Hours', 'Line', 'House', 'Run'],
    descTemplate: [
      'Navigate pitch-black corridors with a fading lantern radius while hunters patrol the darkness.',
      'Survive relentless night waves inside claustrophobic mist with limited stamina and upgrades.',
    ],
    controlsMap: {
      maze_escape: 'WASD / Arrows to move silently, Shift to sprint away from hunters',
      survival_arena: 'WASD / Arrows to evade creatures, collect light shards for upgrades',
    },
    themes: ['crimson', 'slate', 'rose', 'copper'],
  },
  {
    category: 'Survival Games',
    count: 19,
    engines: ['survival_arena', 'maze_escape', 'city_sim'],
    accents: ['#D97706', '#EF4444', '#10B981', '#F97316'],
    bgs: ['#181410', '#171111', '#101814', '#19130F'],
    prefixes: ['Ash', 'Frost', 'Outlast', 'Wasteland', 'Bunker', 'Timber', 'Barren', 'Last', 'Shelter', 'Iron', 'Wild', 'Storm', 'Ridge', 'Crater', 'Ember', 'Nomad', 'Zero', 'Drift', 'Stranded'],
    nouns: ['Night', 'Camp', 'Zone', 'Protocol', 'Watch', 'Hold', 'Dawn', 'Front', 'Shelter', 'Grid', 'Siege', 'Line', 'Point', 'Run', 'Valley', 'Harbor', 'Base', 'Trail', 'Survival'],
    descTemplate: [
      'Hold out against escalating hostile swarms, collect experience orbs, and stack powerful weapon upgrades.',
      'Manage scarce food, power, and shelter integrity to endure harsh seasonal storms.',
    ],
    controlsMap: {
      survival_arena: 'WASD / Arrows to move & kite hordes, pick 1 of 3 upgrades on level up',
      maze_escape: 'WASD / Arrows to scavenge supply keys and escape the danger sector',
      city_sim: 'Click survival actions to stockpile supplies and fortify shelter',
    },
    themes: ['amber', 'crimson', 'emerald', 'copper'],
  },
  {
    category: 'Simulation Games',
    count: 19,
    engines: ['city_sim', 'tower_defense'],
    accents: ['#0EA5E9', '#10B981', '#F59E0B', '#6366F1'],
    bgs: ['#0F161D', '#101915', '#191610', '#12131D'],
    prefixes: ['Metro', 'Solar', 'Harbor', 'Foundry', 'Orbital', 'Alpine', 'Roast', 'Grid', 'Timber', 'Freight', 'Depot', 'Civic', 'Terra', 'Aero', 'Hydro', 'Studio', 'Port', 'Green', 'Market'],
    nouns: ['Builder', 'Tycoon', 'Sim', 'Works', 'Station', 'Town', 'Cafe', 'Manager', 'Empire', 'Line', 'Dock', 'Yard', 'Park', 'Base', 'Lab', 'Hub', 'Forge', 'Farm', 'Planner'],
    descTemplate: [
      'Balance credits, power, food, and morale while constructing upgrades across escalating production cycles.',
      'Design automated defense & logistics lanes to keep your facility running under peak demand.',
    ],
    controlsMap: {
      city_sim: 'Click build & trade cards to expand output and hit milestone targets',
      tower_defense: 'Select system unit and place along the facility grid before wave start',
    },
    themes: ['cobalt', 'emerald', 'amber', 'indigo'],
  },
  {
    category: 'Educational Games',
    count: 20,
    engines: ['logic_quiz', 'memory_matrix'],
    accents: ['#14B8A6', '#3B82F6', '#F59E0B', '#10B981'],
    bgs: ['#101818', '#10151E', '#191610', '#101914'],
    prefixes: ['Quick', 'Prime', 'Atlas', 'Lab', 'Code', 'Math', 'Cosmos', 'History', 'Lexicon', 'Science', 'Logic', 'Geo', 'Element', 'Syntax', 'Number', 'Fact', 'Vector', 'Chrono', 'Word', 'Scholar'],
    nouns: ['Quiz', 'Sprint', 'Drill', 'Trainer', 'Challenge', 'Academy', 'Recall', 'Master', 'Check', 'Match', 'Studio', 'Arena', 'Round', 'Cards', 'Test', 'Lab', 'Grid', 'Dex', 'Deck', 'Quest'],
    descTemplate: [
      'Fast offline knowledge challenges covering math, physics, programming, geography, space, and vocabulary.',
      'Visual memory decks pairing key facts, symbols, and concepts with streak bonuses.',
    ],
    controlsMap: {
      logic_quiz: 'Click answer choices or press keys 1–4 before the round timer ends',
      memory_matrix: 'Click tiles to reveal and pair matching concepts',
    },
    themes: ['teal', 'cobalt', 'amber', 'emerald'],
  },
  {
    category: 'Classic Games',
    count: 19,
    engines: ['snake_nibbler', 'brick_breaker', 'board_strategy', 'sliding_merge', 'asteroid_vector'],
    accents: ['#EAB308', '#E11D48', '#10B981', '#6366F1'],
    bgs: ['#181710', '#191114', '#101815', '#13131E'],
    prefixes: ['Classic', 'Pocket', 'Retro', 'Timeless', 'Tabletop', 'Vintage', 'Golden', 'Arcade', 'Parlor', 'Grand', 'Royal', 'Master', 'Home', 'Corner', 'Sunday', 'Evening', 'Solid', 'Crisp', 'Original'],
    nouns: ['Snake', 'Breakout', 'Four', 'Grid', 'Tiles', 'Orbit', 'Match', 'Blocks', 'Bounce', 'Check', 'Line', 'Merge', 'Dash', 'Stack', 'Rally', 'Board', 'Rings', 'Logic', 'Play'],
    descTemplate: [
      'Faithfully tuned offline parlor and arcade classics engineered for crisp controls and zero distractions.',
      'Challenge a clever AI bot or chase your all-time personal record straight from your local drive.',
    ],
    controlsMap: {
      snake_nibbler: 'WASD / Arrows to steer and grow without hitting obstacles',
      brick_breaker: 'Mouse or A/D to slide paddle, Space to launch ball',
      board_strategy: 'Click any cell/column to outplay the bot',
      sliding_merge: 'Arrow keys / WASD to slide and merge matching tiles',
      asteroid_vector: 'Left/Right rotate, Up thrust, Space fire',
    },
    themes: ['ochre', 'crimson', 'emerald', 'indigo'],
  },
];

const QUIZ_TOPICS: NonNullable<GameConfig['topic']>[] = [
  'math',
  'science',
  'space',
  'coding',
  'history',
  'geography',
  'words',
  'logic',
];

const SPORT_MODES: NonNullable<GameConfig['sportMode']>[] = [
  'hockey',
  'tennis',
  'pingpong',
  'badminton',
  'squash',
  'volleyball',
];

const BOARD_MODES: NonNullable<GameConfig['boardMode']>[] = [
  'connect4',
  'tictactoe',
  'reversi',
];

const SIM_THEMES: NonNullable<GameConfig['simTheme']>[] = [
  'city',
  'farm',
  'cafe',
  'space',
  'factory',
  'kingdom',
  'harbor',
  'studio',
];

const FIRE_MODES: NonNullable<GameConfig['fireMode']>[] = [
  'rapid',
  'spread',
  'burst',
  'laser',
  'twin',
];

function buildCatalog(): GameItem[] {
  const games: GameItem[] = [];
  const usedTitles = new Set<string>();
  let globalIndex = 1;

  for (const bp of BLUEPRINTS) {
    for (let i = 0; i < bp.count; i++) {
      const prefix = bp.prefixes[i % bp.prefixes.length];
      const noun = bp.nouns[(i * 3 + Math.floor(i / bp.prefixes.length) + globalIndex) % bp.nouns.length];
      let title = `${prefix} ${noun}`;
      let suffix = 2;
      while (usedTitles.has(title)) {
        title = `${prefix} ${noun} ${suffix}`;
        suffix++;
      }
      usedTitles.add(title);

      const engine = bp.engines[i % bp.engines.length];
      const accent = bp.accents[i % bp.accents.length];
      const bgDark = bp.bgs[i % bp.bgs.length];
      const theme = bp.themes[i % bp.themes.length];
      const difficulty = (((i + globalIndex) % 3) + 1) as 1 | 2 | 3;

      const config: GameConfig = {
        speed: Number((0.9 + ((i % 6) * 0.14)).toFixed(2)),
        difficulty,
        theme,
        variant: i % 5,
        seed: globalIndex * 137 + i * 31,
        fogRadius: bp.category === 'Horror Games' ? 115 + (i % 4) * 18 : 260,
        gridSize: engine === 'sliding_merge' ? (i % 3 === 0 ? 5 : 4) : engine === 'memory_matrix' ? (i % 2 === 0 ? 4 : 6) : 8,
        topic: QUIZ_TOPICS[(i + globalIndex) % QUIZ_TOPICS.length],
        sportMode: SPORT_MODES[i % SPORT_MODES.length],
        boardMode: BOARD_MODES[i % BOARD_MODES.length],
        overs: [2, 3, 5][i % 3],
        shots: [5, 7, 10][i % 3],
        simTheme: SIM_THEMES[(i + globalIndex) % SIM_THEMES.length],
        wrapWalls: i % 2 === 0,
        fireMode: FIRE_MODES[i % FIRE_MODES.length],
        targetScore: 1000 + (i % 5) * 400,
      };

      const rawDesc = bp.descTemplate[i % bp.descTemplate.length];
      const controls = bp.controlsMap[engine] || 'WASD / Arrows / Mouse to play';

      games.push({
        id: `hub-game-${String(globalIndex).padStart(3, '0')}`,
        index: globalIndex,
        title,
        category: bp.category,
        description: rawDesc,
        controls,
        engine,
        accent,
        bgDark,
        motif: (globalIndex + i * 7) % 12,
        config,
      });

      globalIndex++;
    }
  }

  return games;
}

export const BUILT_IN_GAMES: GameItem[] = buildCatalog();

export function getCategoryCounts(): { category: GameCategory; count: number; accent: string }[] {
  return GAME_CATEGORIES.map((cat) => {
    const matching = BUILT_IN_GAMES.filter((g) => g.category === cat);
    return {
      category: cat,
      count: matching.length,
      accent: matching[0]?.accent || '#E11D48',
    };
  });
}

export const TOTAL_BUILT_IN_GAMES = BUILT_IN_GAMES.length;
