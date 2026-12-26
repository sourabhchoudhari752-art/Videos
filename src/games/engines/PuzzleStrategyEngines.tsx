import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EngineCallbacks } from './ArcadeCanvasEngines';
import { soundEngine } from '../../lib/sound';

const QUIZ_BANKS: Record<string, { q: string; opts: string[]; a: number }[]> = {
  math: [
    { q: 'What is 15 × 14?', opts: ['200', '210', '224', '196'], a: 1 },
    { q: 'Square root of 289?', opts: ['16', '17', '18', '19'], a: 1 },
    { q: 'What is 2⁸?', opts: ['128', '256', '512', '248'], a: 1 },
    { q: 'Sum of interior angles of a pentagon?', opts: ['360°', '540°', '720°', '480°'], a: 1 },
    { q: 'Value of 3! + 4! ?', opts: ['24', '30', '36', '18'], a: 1 },
    { q: 'What is 17% of 200?', opts: ['34', '28', '38', '32'], a: 0 },
  ],
  science: [
    { q: 'Which gas makes up ~78% of Earth’s atmosphere?', opts: ['Oxygen', 'Nitrogen', 'Carbon Dioxide', 'Argon'], a: 1 },
    { q: 'Chemical symbol for Tungsten?', opts: ['Tg', 'W', 'Tu', 'Tn'], a: 1 },
    { q: 'SI unit of electrical resistance?', opts: ['Watt', 'Volt', 'Ohm', 'Ampere'], a: 2 },
    { q: 'Powerhouse organelle of the cell?', opts: ['Ribosome', 'Nucleus', 'Mitochondria', 'Golgi'], a: 2 },
    { q: 'Speed of light in vacuum (approx)?', opts: ['300,000 km/s', '150,000 km/s', '30,000 km/s', '3,000 km/s'], a: 0 },
  ],
  space: [
    { q: 'Largest moon of Saturn?', opts: ['Europa', 'Titan', 'Ganymede', 'Phobos'], a: 1 },
    { q: 'Planet with the highest surface temperature?', opts: ['Mercury', 'Venus', 'Mars', 'Jupiter'], a: 1 },
    { q: 'Galaxy nearest to the Milky Way?', opts: ['Andromeda', 'Sombrero', 'Triangulum', 'Whirlpool'], a: 0 },
    { q: 'Boundary around a black hole?', opts: ['Corona', 'Event Horizon', 'Oort Cloud', 'Photosphere'], a: 1 },
    { q: 'First spacecraft to leave the Solar System?', opts: ['Pioneer 10', 'Voyager 1', 'Cassini', 'New Horizons'], a: 1 },
  ],
  coding: [
    { q: 'Time complexity of binary search?', opts: ['O(n)', 'O(log n)', 'O(n²)', 'O(1)'], a: 1 },
    { q: 'Which structure follows LIFO order?', opts: ['Queue', 'Stack', 'Heap', 'Graph'], a: 1 },
    { q: 'HTTP status for Unauthorized?', opts: ['400', '401', '403', '404'], a: 1 },
    { q: 'What does SQL stand for?', opts: ['Structured Query Language', 'Simple Queue Logic', 'System Query Link', 'Static Quick List'], a: 0 },
    { q: 'Which keyword creates a block-scoped constant in JS?', opts: ['var', 'const', 'static', 'final'], a: 1 },
  ],
  history: [
    { q: 'Year the printing press was invented by Gutenberg?', opts: ['1340', '1440', '1540', '1610'], a: 1 },
    { q: 'Ancient trade route connecting East & West?', opts: ['Amber Way', 'Silk Road', 'Royal Road', 'Spice Trail'], a: 1 },
    { q: 'First person to orbit the Earth?', opts: ['Neil Armstrong', 'Yuri Gagarin', 'Buzz Aldrin', 'John Glenn'], a: 1 },
    { q: 'Wonder located in Giza, Egypt?', opts: ['Colossus', 'Great Pyramid', 'Lighthouse', 'Hanging Gardens'], a: 1 },
  ],
  geography: [
    { q: 'Deepest known ocean trench?', opts: ['Tonga', 'Java', 'Mariana', 'Puerto Rico'], a: 2 },
    { q: 'Capital city of Japan?', opts: ['Kyoto', 'Osaka', 'Tokyo', 'Nagoya'], a: 2 },
    { q: 'Longest river in South America?', opts: ['Paraná', 'Orinoco', 'Amazon', 'São Francisco'], a: 2 },
    { q: 'Desert covering much of northern Africa?', opts: ['Gobi', 'Kalahari', 'Sahara', 'Atacama'], a: 2 },
  ],
  words: [
    { q: 'Synonym for “Resilient”?', opts: ['Fragile', 'Adaptable', 'Rigid', 'Silent'], a: 1 },
    { q: 'Antonym for “Opaque”?', opts: ['Cloudy', 'Dense', 'Transparent', 'Solid'], a: 2 },
    { q: 'Meaning of “Ephemeral”?', opts: ['Permanent', 'Short-lived', 'Ancient', 'Hidden'], a: 1 },
    { q: 'Meaning of “Pragmatic”?', opts: ['Practical', 'Poetic', 'Risky', 'Slow'], a: 0 },
  ],
  logic: [
    { q: 'Next in sequence: 2, 6, 12, 20, 30, ?', opts: ['38', '40', '42', '44'], a: 2 },
    { q: 'If all A are B, and some B are C, are all A necessarily C?', opts: ['Yes', 'No', 'Always', 'Impossible to ask'], a: 1 },
    { q: 'Next in Fibonacci: 5, 8, 13, 21, ?', opts: ['29', '34', '36', '32'], a: 1 },
    { q: 'A bat and ball cost $1.10. Bat is $1 more. Ball costs?', opts: ['$0.10', '$0.05', '$0.15', '$0.01'], a: 1 },
  ],
};

// ---------------- TILE MATCH (Match-3) ----------------
const TileMatchGame: React.FC<EngineCallbacks> = ({ game, onScoreChange, onGameOver, restartKey }) => {
  const N = 6;
  const colors = ['#E11D48', '#F59E0B', '#10B981', '#3B82F6', '#A855F7'];
  const makeBoard = () => Array.from({ length: N * N }, () => Math.floor(Math.random() * colors.length));
  const [board, setBoard] = useState<number[]>(makeBoard);
  const [sel, setSel] = useState<number | null>(null);
  const [moves, setMoves] = useState(20);
  const [score, setScore] = useState(0);

  useEffect(() => {
    setBoard(makeBoard());
    setSel(null);
    setMoves(20);
    setScore(0);
  }, [restartKey, game.id]);

  const clearMatches = (grid: number[]) => {
    const next = [...grid];
    const hit = new Set<number>();
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N - 2; c++) {
        const i = r * N + c;
        if (next[i] === next[i + 1] && next[i] === next[i + 2]) {
          hit.add(i); hit.add(i + 1); hit.add(i + 2);
        }
      }
    }
    for (let c = 0; c < N; c++) {
      for (let r = 0; r < N - 2; r++) {
        const i = r * N + c;
        if (next[i] === next[i + N] && next[i] === next[i + N * 2]) {
          hit.add(i); hit.add(i + N); hit.add(i + N * 2);
        }
      }
    }
    if (hit.size === 0) return { grid: next, cleared: 0 };
    hit.forEach((idx) => (next[idx] = Math.floor(Math.random() * colors.length)));
    return { grid: next, cleared: hit.size };
  };

  const handleTap = (idx: number) => {
    if (moves <= 0) return;
    if (sel === null) { setSel(idx); soundEngine.playClick(); return; }
    if (sel === idx) { setSel(null); return; }
    const sr = Math.floor(sel / N), sc = sel % N;
    const tr = Math.floor(idx / N), tc = idx % N;
    if (Math.abs(sr - tr) + Math.abs(sc - tc) !== 1) { setSel(idx); return; }

    const swapped = [...board];
    [swapped[sel], swapped[idx]] = [swapped[idx], swapped[sel]];
    const { grid, cleared } = clearMatches(swapped);
    const nextMoves = moves - 1;
    setMoves(nextMoves);
    setSel(null);
    if (cleared > 0) {
      const gained = cleared * 45;
      const ns = score + gained;
      setScore(ns);
      setBoard(grid);
      soundEngine.playScore();
      onScoreChange(ns, 1);
      if (nextMoves <= 0) onGameOver(ns, 1);
    } else {
      soundEngine.playHit();
      setBoard(swapped);
      if (nextMoves <= 0) onGameOver(score, 1);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 p-4">
      <div className="flex gap-6 font-mono text-sm tabular-nums text-zinc-200">
        <span>SCORE: {score}</span>
        <span>MOVES LEFT: {moves}</span>
      </div>
      <div className="grid grid-cols-6 gap-2 bg-[#12161d] p-3 rounded-xl border border-white/10">
        {board.map((val, idx) => (
          <button
            key={idx}
            onClick={() => handleTap(idx)}
            className={`w-12 h-12 sm:w-14 sm:h-14 rounded-lg transition-transform active:scale-95 ${
              sel === idx ? 'ring-2 ring-white scale-105' : ''
            }`}
            style={{ backgroundColor: colors[val] }}
            aria-label={`Tile ${idx + 1}`}
          />
        ))}
      </div>
    </div>
  );
};

// ---------------- SLIDING MERGE (2048) ----------------
const SlidingMergeGame: React.FC<EngineCallbacks> = ({ game, onScoreChange, onGameOver, restartKey }) => {
  const N = game.config.gridSize === 5 ? 5 : 4;
  const seedBoard = () => {
    const arr = Array(N * N).fill(0);
    const a = Math.floor(Math.random() * arr.length);
    let b = Math.floor(Math.random() * arr.length);
    while (b === a) b = Math.floor(Math.random() * arr.length);
    arr[a] = 2; arr[b] = Math.random() < 0.8 ? 2 : 4;
    return arr;
  };
  const [grid, setGrid] = useState<number[]>(seedBoard);
  const [score, setScore] = useState(0);
  const gridRef = useRef(grid);
  gridRef.current = grid;
  const scoreRef = useRef(score);
  scoreRef.current = score;
  const endedRef = useRef(false);

  useEffect(() => {
    const seeded = seedBoard();
    setGrid(seeded);
    gridRef.current = seeded;
    setScore(0);
    scoreRef.current = 0;
    endedRef.current = false;
  }, [restartKey, game.id]);

  const slideLine = (line: number[]) => {
    const nonZero = line.filter((x) => x > 0);
    let gained = 0;
    const out: number[] = [];
    for (let i = 0; i < nonZero.length; i++) {
      if (nonZero[i] === nonZero[i + 1]) {
        const merged = nonZero[i] * 2;
        out.push(merged); gained += merged; i++;
      } else {
        out.push(nonZero[i]);
      }
    }
    while (out.length < N) out.push(0);
    return { out, gained };
  };

  const move = useCallback(
    (dir: 'left' | 'right' | 'up' | 'down') => {
      if (endedRef.current) return;
      const prev = gridRef.current;
      const next = [...prev];
      let totalGain = 0;
      for (let i = 0; i < N; i++) {
        const line = Array.from({ length: N }, (_, k) =>
          dir === 'left' || dir === 'right' ? prev[i * N + k] : prev[k * N + i]
        );
        if (dir === 'right' || dir === 'down') line.reverse();
        const { out, gained } = slideLine(line);
        if (dir === 'right' || dir === 'down') out.reverse();
        totalGain += gained;
        for (let k = 0; k < N; k++) {
          if (dir === 'left' || dir === 'right') next[i * N + k] = out[k];
          else next[k * N + i] = out[k];
        }
      }
      const changed = next.some((v, idx) => v !== prev[idx]);
      if (!changed) return;
      const empties = next.map((v, idx) => (v === 0 ? idx : -1)).filter((x) => x >= 0);
      if (empties.length > 0) {
        next[empties[Math.floor(Math.random() * empties.length)]] = Math.random() < 0.85 ? 2 : 4;
      }
      gridRef.current = next;
      setGrid(next);

      const nextScore = scoreRef.current + totalGain;
      if (totalGain > 0) {
        scoreRef.current = nextScore;
        setScore(nextScore);
        soundEngine.playScore();
        onScoreChange(nextScore, Math.max(1, Math.floor(Math.log2(Math.max(2, ...next)))));
      } else {
        soundEngine.playClick();
      }

      if (empties.length <= 1) {
        const canMove = next.some((v, idx) => {
          const r = Math.floor(idx / N), c = idx % N;
          return (c + 1 < N && v === next[idx + 1]) || (r + 1 < N && v === next[idx + N]);
        });
        if (!canMove) {
          endedRef.current = true;
          onGameOver(nextScore, 1);
        }
      }
    },
    [N, onGameOver, onScoreChange]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'a') { e.preventDefault(); move('left'); }
      if (e.key === 'ArrowRight' || e.key === 'd') { e.preventDefault(); move('right'); }
      if (e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); move('up'); }
      if (e.key === 'ArrowDown' || e.key === 's') { e.preventDefault(); move('down'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move]);

  const tileColor = (v: number) => {
    if (v === 0) return '#1c212b';
    if (v <= 4) return '#2f3644';
    if (v <= 16) return '#b45309';
    if (v <= 64) return '#be123c';
    if (v <= 256) return '#0f766e';
    return '#1d4ed8';
  };

  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 p-4">
      <div className="flex gap-6 font-mono text-sm tabular-nums text-zinc-200">
        <span>SCORE: {score}</span>
        <span>MAX TILE: {Math.max(...grid)}</span>
      </div>
      <div
        className="grid gap-2 bg-[#11151c] p-3 rounded-xl border border-white/10"
        style={{ gridTemplateColumns: `repeat(${N}, minmax(0, 1fr))` }}
      >
        {grid.map((v, i) => (
          <div
            key={i}
            className="w-14 h-14 sm:w-16 sm:h-16 rounded-lg flex items-center justify-center font-mono font-bold text-lg text-white tabular-nums"
            style={{ backgroundColor: tileColor(v) }}
          >
            {v > 0 ? v : ''}
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        {(['left', 'up', 'down', 'right'] as const).map((d) => (
          <button
            key={d}
            onClick={() => move(d)}
            className="px-4 py-1.5 rounded-lg bg-[#1a1f29] hover:bg-[#252c3b] text-xs font-medium text-zinc-200 capitalize"
          >
            {d}
          </button>
        ))}
      </div>
    </div>
  );
};

// ---------------- MEMORY MATRIX ----------------
const MemoryMatrixGame: React.FC<EngineCallbacks> = ({ game, onScoreChange, onGameOver, restartKey }) => {
  const symbols = ['▲', '◆', '●', '■', '★', '✦', '⬢', '✚'];
  const build = () => {
    const pairs = [...symbols, ...symbols];
    for (let i = pairs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
    }
    return pairs;
  };
  const [cards, setCards] = useState<string[]>(build);
  const [flipped, setFlipped] = useState<number[]>([]);
  const [matched, setMatched] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [score, setScore] = useState(0);
  const flipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (flipTimerRef.current) { clearTimeout(flipTimerRef.current); flipTimerRef.current = null; }
    setCards(build()); setFlipped([]); setMatched([]); setMoves(0); setScore(0);
    return () => { if (flipTimerRef.current) { clearTimeout(flipTimerRef.current); flipTimerRef.current = null; } };
  }, [restartKey, game.id]);

  const flip = (idx: number) => {
    if (flipped.length === 2 || flipped.includes(idx) || matched.includes(idx)) return;
    soundEngine.playClick();
    const next = [...flipped, idx];
    setFlipped(next);
    if (next.length === 2) {
      setMoves((m) => m + 1);
      if (cards[next[0]] === cards[next[1]]) {
        const nm = [...matched, next[0], next[1]];
        setMatched(nm);
        setFlipped([]);
        const ns = score + 120;
        setScore(ns);
        soundEngine.playScore();
        onScoreChange(ns, 1);
        if (nm.length === cards.length) {
          soundEngine.playWin();
          onGameOver(ns + Math.max(0, 300 - moves * 10), 1);
        }
      } else {
        if (flipTimerRef.current) clearTimeout(flipTimerRef.current);
        flipTimerRef.current = setTimeout(() => {
          flipTimerRef.current = null;
          setFlipped([]);
        }, 650);
      }
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 p-4">
      <div className="flex gap-6 font-mono text-sm tabular-nums text-zinc-200">
        <span>SCORE: {score}</span>
        <span>MATCHES: {matched.length / 2}/8</span>
        <span>MOVES: {moves}</span>
      </div>
      <div className="grid grid-cols-4 gap-2.5 bg-[#12161d] p-3.5 rounded-xl border border-white/10">
        {cards.map((sym, i) => {
          const open = flipped.includes(i) || matched.includes(i);
          return (
            <button
              key={i}
              onClick={() => flip(i)}
              className={`w-16 h-16 rounded-lg text-2xl font-bold transition-colors ${
                matched.includes(i)
                  ? 'bg-emerald-600/30 border border-emerald-500/60 text-emerald-300'
                  : open
                  ? 'bg-rose-600 text-white'
                  : 'bg-[#1f2531] hover:bg-[#2a3242] text-transparent border border-white/5'
              }`}
            >
              {open ? sym : '?'}
            </button>
          );
        })}
      </div>
    </div>
  );
};

// ---------------- LOGIC / EDUCATIONAL QUIZ ----------------
const LogicQuizGame: React.FC<EngineCallbacks> = ({ game, onScoreChange, onGameOver, restartKey }) => {
  const bank = useMemo(() => QUIZ_BANKS[game.config.topic || 'math'] || QUIZ_BANKS.math, [game.config.topic]);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const quizTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (quizTimerRef.current) { clearTimeout(quizTimerRef.current); quizTimerRef.current = null; }
    setIdx(0); setScore(0); setFeedback(null);
    return () => { if (quizTimerRef.current) { clearTimeout(quizTimerRef.current); quizTimerRef.current = null; } };
  }, [restartKey, game.id]);

  const current = bank[idx] || bank[0];
  const answer = (choice: number) => {
    if (feedback) return;
    const ok = choice === current.a;
    const ns = ok ? score + 200 : score;
    setScore(ns);
    setFeedback(ok ? 'Correct!' : `Answer: ${current.opts[current.a]}`);
    if (ok) soundEngine.playScore(); else soundEngine.playHit();
    onScoreChange(ns, idx + 1);
    if (quizTimerRef.current) clearTimeout(quizTimerRef.current);
    quizTimerRef.current = setTimeout(() => {
      quizTimerRef.current = null;
      setFeedback(null);
      if (idx + 1 >= bank.length) onGameOver(ns, 1);
      else setIdx(idx + 1);
    }, 850);
  };

  return (
    <div className="flex flex-col items-center justify-center h-full max-w-xl mx-auto p-6 text-center gap-5">
      <div className="font-mono text-xs text-zinc-400 tabular-nums">
        QUESTION {idx + 1} / {bank.length} · TOPIC: {(game.config.topic || 'math').toUpperCase()} · SCORE: {score}
      </div>
      <h3 className="text-2xl font-semibold text-white">{current.q}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
        {current.opts.map((opt, i) => (
          <button
            key={i}
            onClick={() => answer(i)}
            className="p-4 rounded-xl bg-[#181d26] hover:bg-[#222937] border border-white/10 text-sm font-medium text-zinc-100 transition-colors"
          >
            {i + 1}. {opt}
          </button>
        ))}
      </div>
      {feedback && <div className="text-sm font-semibold text-amber-400">{feedback}</div>}
    </div>
  );
};

// ---------------- BOARD STRATEGY (Connect-4 vs AI) ----------------
const BoardStrategyGame: React.FC<EngineCallbacks> = ({ game, onScoreChange, onGameOver, restartKey }) => {
  const ROWS = 6, COLS = 7;
  const empty = () => Array(ROWS * COLS).fill(0);
  const [board, setBoard] = useState<number[]>(empty);
  const [status, setStatus] = useState('Your turn (Red)');
  const [locked, setLocked] = useState(false);
  const aiTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (aiTimerRef.current) { clearTimeout(aiTimerRef.current); aiTimerRef.current = null; }
    setBoard(empty()); setStatus('Your turn (Red)'); setLocked(false);
    return () => { if (aiTimerRef.current) { clearTimeout(aiTimerRef.current); aiTimerRef.current = null; } };
  }, [restartKey, game.id]);

  const checkWin = (b: number[], player: number) => {
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (b[r * COLS + c] !== player) continue;
        for (const [dr, dc] of dirs) {
          let cnt = 0;
          for (let k = 0; k < 4; k++) {
            const rr = r + dr * k, cc = c + dc * k;
            if (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && b[rr * COLS + cc] === player) cnt++;
          }
          if (cnt === 4) return true;
        }
      }
    }
    return false;
  };

  const dropIn = (b: number[], col: number, player: number) => {
    for (let r = ROWS - 1; r >= 0; r--) {
      if (b[r * COLS + col] === 0) {
        const next = [...b];
        next[r * COLS + col] = player;
        return next;
      }
    }
    return null;
  };

  const handleCol = (col: number) => {
    if (locked) return;
    const afterPlayer = dropIn(board, col, 1);
    if (!afterPlayer) return;
    soundEngine.playClick();
    setBoard(afterPlayer);
    if (checkWin(afterPlayer, 1)) {
      setStatus('Victory! You connected four.');
      soundEngine.playWin();
      onScoreChange(500, 1);
      onGameOver(500, 1);
      setLocked(true);
      return;
    }
    setLocked(true);
    setStatus('AI thinking...');
    if (aiTimerRef.current) clearTimeout(aiTimerRef.current);
    aiTimerRef.current = setTimeout(() => {
      aiTimerRef.current = null;
      const validCols = Array.from({ length: COLS }, (_, c) => c).filter((c) => afterPlayer[c] === 0);
      if (validCols.length === 0) { setStatus('Draw game.'); onGameOver(150, 1); return; }
      let pick = validCols[Math.floor(Math.random() * validCols.length)];
      for (const c of validCols) {
        const t = dropIn(afterPlayer, c, 2);
        if (t && checkWin(t, 2)) { pick = c; break; }
      }
      if (pick === undefined || !dropIn(afterPlayer, pick, 2)) pick = validCols[0];
      const afterAi = dropIn(afterPlayer, pick, 2)!;
      setBoard(afterAi);
      if (checkWin(afterAi, 2)) {
        setStatus('AI connected four.');
        soundEngine.playLose();
        onGameOver(100, 1);
      } else {
        setStatus('Your turn (Red)');
        setLocked(false);
      }
    }, 360);
  };

  return (
    <div className="flex flex-col items-center justify-center h-full gap-4 p-4">
      <div className="text-sm font-medium text-zinc-200">{status}</div>
      <div className="grid grid-cols-7 gap-2 bg-[#141a24] p-3 rounded-xl border border-white/10">
        {board.map((cell, i) => (
          <button
            key={i}
            onClick={() => handleCol(i % COLS)}
            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full border border-white/10 transition-colors"
            style={{
              backgroundColor: cell === 1 ? '#E11D48' : cell === 2 ? '#F59E0B' : '#0b0e14',
            }}
            aria-label={`Column ${(i % COLS) + 1}`}
          />
        ))}
      </div>
    </div>
  );
};

// ---------------- TOWER DEFENSE ----------------
const TowerDefenseGame: React.FC<EngineCallbacks> = ({ game, paused, onScoreChange, onGameOver, restartKey }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const onScoreRef = useRef(onScoreChange);
  onScoreRef.current = onScoreChange;
  const onGameOverRef = useRef(onGameOver);
  onGameOverRef.current = onGameOver;
  const [towerKind, setTowerKind] = useState<'cannon' | 'frost' | 'laser'>('cannon');
  const kindRef = useRef(towerKind);
  kindRef.current = towerKind;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 760, H = 440;
    const path = [
      { x: 0, y: 120 }, { x: 220, y: 120 }, { x: 220, y: 310 },
      { x: 520, y: 310 }, { x: 520, y: 130 }, { x: 760, y: 130 },
    ];
    let credits = 180;
    let baseHp = 10;
    let score = 0;
    let wave = 1;
    let spawnTimer = 0;
    let waveTimer = 0;
    let lastTime = performance.now();
    let alive = true;
    const towers: { x: number; y: number; k: 'cannon' | 'frost' | 'laser'; cd: number }[] = [];
    const enemies: { seg: number; x: number; y: number; hp: number; maxHp: number; sp: number; slow: number }[] = [];
    const shots: { x1: number; y1: number; x2: number; y2: number; c: string; ttl: number }[] = [];

    const onClick = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * W;
      const y = ((e.clientY - rect.top) / rect.height) * H;
      const cost = kindRef.current === 'cannon' ? 50 : kindRef.current === 'frost' ? 65 : 85;
      if (credits < cost) return;
      if (towers.some((t) => Math.hypot(t.x - x, t.y - y) < 38)) return;
      towers.push({ x, y, k: kindRef.current, cd: 0 });
      credits -= cost;
      soundEngine.playClick();
    };
    canvas.addEventListener('mousedown', onClick);

    let raf = 0;
    const loop = (now: number) => {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      const dt = Math.min(40, Math.max(1, now - lastTime));
      lastTime = now;
      if (pausedRef.current) return;
      const step = Math.min(2.2, Math.max(0.25, dt / 16.67));

      ctx.fillStyle = '#0e131b'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#252d3c'; ctx.lineWidth = 42; ctx.lineJoin = 'round';
      ctx.beginPath();
      path.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();

      spawnTimer += step;
      if (spawnTimer >= Math.max(28, 70 - wave * 5)) {
        spawnTimer = 0;
        const hp = 2 + wave;
        enemies.push({ seg: 0, x: path[0].x, y: path[0].y, hp, maxHp: hp, sp: 1.35 + wave * 0.14, slow: 0 });
      }
      waveTimer += step;
      if (waveTimer >= 600) { waveTimer = 0; wave++; }

      for (let i = enemies.length - 1; i >= 0; i--) {
        const en = enemies[i];
        const target = path[en.seg + 1];
        if (!target) { enemies.splice(i, 1); baseHp--; soundEngine.playHit(); if (baseHp <= 0) { alive = false; onGameOverRef.current(score, wave); return; } continue; }
        const dx = target.x - en.x, dy = target.y - en.y, d = Math.hypot(dx, dy);
        const sp = (en.slow > 0 ? en.sp * 0.5 : en.sp) * step;
        if (en.slow > 0) en.slow = Math.max(0, en.slow - step);
        if (d <= sp || d <= 0.001) en.seg++;
        else { en.x += (dx / d) * sp; en.y += (dy / d) * sp; }
        ctx.fillStyle = en.slow > 0 ? '#38bdf8' : '#e11d48';
        ctx.beginPath(); ctx.arc(en.x, en.y, 11, 0, Math.PI * 2); ctx.fill();
      }

      towers.forEach((t) => {
        if (t.cd > 0) t.cd = Math.max(0, t.cd - step);
        const range = t.k === 'laser' ? 165 : 130;
        if (t.cd <= 0) {
          const hit = enemies.find((en) => Math.hypot(en.x - t.x, en.y - t.y) < range);
          if (hit) {
            hit.hp -= t.k === 'laser' ? 1.8 : t.k === 'cannon' ? 1.2 : 0.7;
            if (t.k === 'frost') hit.slow = 70;
            shots.push({ x1: t.x, y1: t.y, x2: hit.x, y2: hit.y, c: t.k === 'frost' ? '#38bdf8' : t.k === 'laser' ? '#f59e0b' : '#f4f4f5', ttl: 6 });
            t.cd = t.k === 'laser' ? 20 : 28;
            if (hit.hp <= 0) {
              const idx = enemies.indexOf(hit);
              if (idx >= 0) { enemies.splice(idx, 1); credits += 20; score += 60; soundEngine.playScore(); onScoreRef.current(score, wave); }
            }
          }
        }
        ctx.fillStyle = t.k === 'frost' ? '#0284c7' : t.k === 'laser' ? '#d97706' : '#e11d48';
        ctx.fillRect(t.x - 14, t.y - 14, 28, 28);
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(t.x, t.y, 5, 0, Math.PI * 2); ctx.fill();
      });

      for (let i = shots.length - 1; i >= 0; i--) {
        const s = shots[i];
        ctx.strokeStyle = s.c; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
        s.ttl -= step;
        if (s.ttl <= 0) shots.splice(i, 1);
      }

      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(0, 0, W, 32);
      ctx.fillStyle = '#f4f4f5'; ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText(`CREDITS ${credits}   WAVE ${wave}   BASE HP ${baseHp}   SCORE ${score}`, 14, 21);
    };
    raf = requestAnimationFrame(loop);

    return () => { alive = false; cancelAnimationFrame(raf); canvas.removeEventListener('mousedown', onClick); };
  }, [game.id, restartKey]);

  return (
    <div className="flex flex-col items-center justify-center h-full gap-3 p-3">
      <canvas ref={canvasRef} width={760} height={440} className="w-full max-w-[760px] rounded-lg border border-white/10 cursor-crosshair" />
      <div className="flex gap-2">
        {[
          { id: 'cannon' as const, label: 'Cannon (50)' },
          { id: 'frost' as const, label: 'Frost (65)' },
          { id: 'laser' as const, label: 'Laser (85)' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTowerKind(t.id)}
            className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              towerKind === t.id ? 'bg-rose-600 text-white' : 'bg-[#1a1f29] text-zinc-300 hover:bg-[#252c3b]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
};

// ---------------- CITY / RESOURCE SIMULATOR ----------------
const CitySimGame: React.FC<EngineCallbacks> = ({ game, onScoreChange, onGameOver, restartKey }) => {
  const [day, setDay] = useState(1);
  const [credits, setCredits] = useState(120);
  const [power, setPower] = useState(60);
  const [morale, setMorale] = useState(75);
  const [output, setOutput] = useState(18);
  const [log, setLog] = useState('Click an action card to expand your hub and reach Day 12.');

  useEffect(() => {
    setDay(1); setCredits(120); setPower(60); setMorale(75); setOutput(18);
    setLog('Click an action card to expand your hub and reach Day 12.');
  }, [restartKey, game.id]);

  const act = (type: 'solar' | 'market' | 'park' | 'upgrade') => {
    if (day >= 12 || power <= 0 || morale <= 0) return;
    let nc = credits, np = power, nm = morale, no = output;
    if (type === 'solar') { nc -= 40; np = Math.min(100, np + 24); no += 6; setLog('Built solar array: +24 Power, +6 Output.'); }
    if (type === 'market') { nc += 65; np = Math.max(0, np - 12); nm = Math.max(0, nm - 4); setLog('Trade cycle complete: +65 Credits.'); }
    if (type === 'park') { nc -= 30; nm = Math.min(100, nm + 20); no += 4; setLog('Opened public deck: +20 Morale.'); }
    if (type === 'upgrade') {
      if (credits < 75) { setLog('Need 75 Credits for core upgrade.'); return; }
      nc -= 75; np = Math.max(0, np - 10); no += 18; setLog('Upgraded facility core: +18 Output!');
    }
    nc += no;
    const nd = day + 1;
    setCredits(nc); setPower(np); setMorale(nm); setOutput(no); setDay(nd);
    const totalScore = Math.max(0, nc + no * 15 + nm * 4);
    soundEngine.playScore();
    onScoreChange(totalScore, nd);
    if (nd >= 12 || np <= 0 || nm <= 0) {
      soundEngine.playWin();
      onGameOver(totalScore, nd);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center h-full max-w-2xl mx-auto p-6 gap-6">
      <div className="text-center">
        <div className="text-xs font-mono text-zinc-400 tabular-nums">
          {(game.config.simTheme || 'city').toUpperCase()} MANAGEMENT · DAY {day} / 12
        </div>
        <h3 className="text-xl font-semibold text-white mt-1">{game.title}</h3>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full">
        {[
          { label: 'Credits', val: credits },
          { label: 'Power', val: `${power}%` },
          { label: 'Morale', val: `${morale}%` },
          { label: 'Output/Day', val: output },
        ].map((m) => (
          <div key={m.label} className="p-4 rounded-xl bg-[#161a23] border border-white/10 text-center">
            <div className="text-xs text-zinc-400">{m.label}</div>
            <div className="text-2xl font-mono font-bold text-white tabular-nums mt-1">{m.val}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 w-full">
        <button onClick={() => act('solar')} className="p-4 rounded-xl bg-[#1a202c] hover:bg-[#232b3a] border border-white/10 text-left">
          <div className="text-sm font-semibold text-white">Build Power Array</div>
          <div className="text-xs text-zinc-400 mt-0.5">-40 Credits · +24 Power</div>
        </button>
        <button onClick={() => act('market')} className="p-4 rounded-xl bg-[#1a202c] hover:bg-[#232b3a] border border-white/10 text-left">
          <div className="text-sm font-semibold text-white">Run Trade Contract</div>
          <div className="text-xs text-zinc-400 mt-0.5">+65 Credits · -12 Power</div>
        </button>
        <button onClick={() => act('park')} className="p-4 rounded-xl bg-[#1a202c] hover:bg-[#232b3a] border border-white/10 text-left">
          <div className="text-sm font-semibold text-white">Community Deck</div>
          <div className="text-xs text-zinc-400 mt-0.5">-30 Credits · +20 Morale</div>
        </button>
        <button onClick={() => act('upgrade')} className="p-4 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-left">
          <div className="text-sm font-semibold text-white">Upgrade Facility Core</div>
          <div className="text-xs text-rose-200/80 mt-0.5">-75 Credits · +18 Output/Day</div>
        </button>
      </div>

      <p className="text-xs text-zinc-400 text-center">{log}</p>
    </div>
  );
};

export const PuzzleStrategyEngine: React.FC<EngineCallbacks> = (props) => {
  switch (props.game.engine) {
    case 'tile_match':
      return <TileMatchGame {...props} />;
    case 'sliding_merge':
      return <SlidingMergeGame {...props} />;
    case 'memory_matrix':
      return <MemoryMatrixGame {...props} />;
    case 'logic_quiz':
      return <LogicQuizGame {...props} />;
    case 'board_strategy':
      return <BoardStrategyGame {...props} />;
    case 'tower_defense':
      return <TowerDefenseGame {...props} />;
    case 'city_sim':
      return <CitySimGame {...props} />;
    default:
      return <TileMatchGame {...props} />;
  }
};
