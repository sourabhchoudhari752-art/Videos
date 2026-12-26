import React, { useEffect, useRef, useState } from 'react';
import type { GameItem } from '../../types/hub';
import { soundEngine } from '../../lib/sound';

export interface EngineCallbacks {
  game: GameItem;
  paused: boolean;
  onScoreChange: (score: number, level: number) => void;
  onGameOver: (finalScore: number, level: number) => void;
  restartKey: number;
}

const W = 800;
const H = 500;

export const ArcadeCanvasEngine: React.FC<EngineCallbacks> = ({
  game,
  paused,
  onScoreChange,
  onGameOver,
  restartKey,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const onScoreRef = useRef(onScoreChange);
  onScoreRef.current = onScoreChange;
  const onGameOverRef = useRef(onGameOver);
  onGameOverRef.current = onGameOver;

  const [upgradeChoices, setUpgradeChoices] = useState<{ id: string; label: string; desc: string }[] | null>(null);
  const upgradePickRef = useRef<((id: string) => void) | null>(null);

  useEffect(() => {
    setUpgradeChoices(null);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const accent = game.accent || '#E11D48';
    const bg = game.bgDark || '#0F1217';
    const speedScale = game.config.speed || 1;
    const diff = game.config.difficulty || 1;

    const keys = new Set<string>();
    const mouse = { x: W / 2, y: H / 2, down: false };

    let jumpHeld = false;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', ' '].includes(e.key)) {
        e.preventDefault();
      }
      const k = e.key.toLowerCase();
      keys.add(k);
      keys.add(e.code);
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keys.delete(k);
      keys.delete(e.code);
      if (k === ' ' || k === 'arrowup' || k === 'w' || e.code === 'Space') {
        jumpHeld = false;
      }
    };
    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * W;
      mouse.y = ((e.clientY - rect.top) / rect.height) * H;
    };
    const handleMouseDown = () => {
      mouse.down = true;
    };
    const handleMouseUp = () => {
      mouse.down = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mouseup', handleMouseUp);

    let rafId = 0;
    let alive = true;
    let score = 0;
    let level = 1;
    let frame = 0;
    let spawnTimer = 0;
    let pickupTimer = 0;
    let levelTimer = 0;
    let blinkTimer = 0;
    let lastTime = performance.now();

    const finish = () => {
      if (!alive) return;
      alive = false;
      soundEngine.playLose();
      onGameOverRef.current(Math.floor(score), level);
    };

    const drawHudStrip = (text: string) => {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(0, 0, W, 34);
      ctx.fillStyle = '#e4e4e7';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText(text, 16, 22);
    };

    // ---------- ENGINE STATE PER TYPE ----------
    const engine = game.engine;

    // 1. ARENA SHOOTER & SURVIVAL ARENA
    const shooter = {
      x: W / 2,
      y: H / 2,
      hp: 100,
      maxHp: 100,
      xp: 0,
      xpNeed: 60,
      fireCd: 0,
      fireRate: engine === 'survival_arena' ? 22 : 12,
      multiShot: game.config.fireMode === 'spread' ? 3 : game.config.fireMode === 'twin' ? 2 : 1,
      moveSpeed: 3.7 * speedScale,
      damage: 1,
      bullets: [] as { x: number; y: number; vx: number; vy: number; r: number; dmg: number }[],
      enemies: [] as { x: number; y: number; hp: number; maxHp: number; r: number; sp: number; color: string }[],
      orbs: [] as { x: number; y: number; v: number }[],
      particles: [] as { x: number; y: number; vx: number; vy: number; life: number; c: string }[],
      frozenForUpgrade: false,
    };

    // 2. SIDE ACTION
    const runner = {
      y: 380,
      vy: 0,
      jumps: 0,
      dashTimer: 0,
      scroll: 0,
      hp: 3,
      obstacles: [] as { x: number; w: number; h: number; air: boolean }[],
      coins: [] as { x: number; y: number; got: boolean }[],
      speed: 5.2 * speedScale,
      spawnCd: 45,
      invuln: 0,
    };

    // 3. GRID RUNNER (Highway Racer)
    const lanes = 4;
    const roadX = 180;
    const roadW = 440;
    const highway = {
      lane: 1,
      x: roadX + roadW * 0.375,
      targetX: roadX + roadW * 0.375,
      speed: 6.5 * speedScale,
      nitro: 100,
      scroll: 0,
      steerCd: 0,
      traffic: [] as { lane: number; y: number; w: number; h: number; sp: number; c: string }[],
      pickups: [] as { lane: number; y: number; got: boolean }[],
      hp: 3,
      invuln: 0,
    };

    // 4. BIKE STUNT
    const bike = {
      x: 160,
      y: 260,
      vy: 0,
      angle: 0,
      angVel: 0,
      worldX: 0,
      speed: 4.6 * speedScale,
      airborne: false,
      airSpin: 0,
      fuel: 100,
      stunts: 0,
    };
    const terrainY = (wx: number) =>
      340 +
      Math.sin(wx * 0.0085) * 48 +
      Math.sin(wx * 0.021 + 1.2) * 24 +
      Math.cos(wx * 0.004) * 20;

    // 5. DRIFT CIRCUIT
    const drift = {
      x: 400,
      y: 410,
      angle: 0,
      speed: 0,
      vx: 0,
      vy: 0,
      lap: 1,
      cp: 0,
      skids: [] as { x: number; y: number; a: number }[],
      checkpoints: [
        { x: 640, y: 260 },
        { x: 400, y: 105 },
        { x: 160, y: 260 },
        { x: 400, y: 410 },
      ],
    };

    // 6. BRICK BREAKER
    const bricks: { x: number; y: number; w: number; h: number; hp: number; maxHp: number }[] = [];
    const initBricks = () => {
      bricks.length = 0;
      const cols = 10;
      const rows = 4 + Math.min(3, level);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (game.config.variant === 2 && (r + c) % 4 === 0) continue;
          const hp = r === 0 ? 3 : r === 1 ? 2 : 1;
          bricks.push({ x: 56 + c * 69, y: 66 + r * 28, w: 62, h: 20, hp, maxHp: hp });
        }
      }
    };
    if (engine === 'brick_breaker') initBricks();
    const paddle = { x: W / 2 - 58, w: 116, lives: 3 };
    const balls = [{ x: W / 2, y: 400, vx: 3.6 * speedScale, vy: -4.8 * speedScale, r: 7 }];

    // 7. SNAKE NIBBLER
    const cell = 25;
    const cols = W / cell;
    const rows = Math.floor((H - 34) / cell);
    const snake = {
      body: [
        { x: 14, y: 9 },
        { x: 13, y: 9 },
        { x: 12, y: 9 },
      ],
      dir: { x: 1, y: 0 },
      nextDir: { x: 1, y: 0 },
      food: { x: 22, y: 9 },
      bonus: null as { x: number; y: number; ttl: number } | null,
      tick: 0,
      stepEvery: Math.max(4, Math.round(9 / speedScale)),
      wrap: Boolean(game.config.wrapWalls),
    };

    // 8. ASTEROID VECTOR
    const ship = {
      x: W / 2,
      y: H / 2,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      cd: 0,
      lives: 3,
      invuln: 90,
      bullets: [] as { x: number; y: number; vx: number; vy: number; ttl: number }[],
      rocks: [] as { x: number; y: number; vx: number; vy: number; r: number }[],
    };
    const spawnRocks = (n: number) => {
      for (let i = 0; i < n; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 190 + Math.random() * 140;
        ship.rocks.push({
          x: (W / 2 + Math.cos(ang) * dist + W) % W,
          y: (H / 2 + Math.sin(ang) * dist + H) % H,
          vx: (Math.random() - 0.5) * 2.4 * speedScale,
          vy: (Math.random() - 0.5) * 2.4 * speedScale,
          r: 28 + Math.random() * 12,
        });
      }
    };
    if (engine === 'asteroid_vector') spawnRocks(5 + diff);

    // 9. MAZE ESCAPE
    const mCols = 16;
    const mRows = 10;
    const mTile = 44;
    const mOx = (W - mCols * mTile) / 2;
    const mOy = 46;
    const maze: number[][] = Array.from({ length: mRows }, (_, r) =>
      Array.from({ length: mCols }, (_, c) => {
        if (r === 0 || r === mRows - 1 || c === 0 || c === mCols - 1) return 1;
        if (r % 2 === 0 && c % 2 === 0 && ((r * 7 + c * 13 + (game.config.seed || 3)) % 3 !== 0)) return 1;
        return 0;
      })
    );
    maze[1][1] = 0;
    maze[1][2] = 0;
    maze[mRows - 2][mCols - 2] = 0;
    const mazeKeys = [
      { x: 2, y: mRows - 2, got: false },
      { x: mCols - 3, y: 1, got: false },
      { x: Math.floor(mCols / 2), y: Math.floor(mRows / 2) + 1, got: false },
    ];
    mazeKeys.forEach((k) => { maze[k.y][k.x] = 0; });
    const explorer = {
      x: mOx + 1.5 * mTile,
      y: mOy + 1.5 * mTile,
      stamina: 100,
      hp: 3,
      invuln: 0,
      enemies: [
        { x: mOx + (mCols - 3.5) * mTile, y: mOy + (mRows - 3.5) * mTile, vx: 1.4 * speedScale, vy: 0.9 * speedScale },
        { x: mOx + 7.5 * mTile, y: mOy + 2.5 * mTile, vx: -1.3 * speedScale, vy: 1.1 * speedScale },
      ],
    };

    const canWalkMaze = (px: number, py: number, rad = 10) => {
      const checks = [
        [px - rad, py - rad],
        [px + rad, py - rad],
        [px - rad, py + rad],
        [px + rad, py + rad],
      ];
      return checks.every(([cx, cy]) => {
        const c = Math.floor((cx - mOx) / mTile);
        const r = Math.floor((cy - mOy) / mTile);
        return r >= 0 && r < mRows && c >= 0 && c < mCols && maze[r][c] === 0;
      });
    };

    // Upgrade picker bridge for survival_arena
    upgradePickRef.current = (id: string) => {
      if (id === 'firerate') shooter.fireRate = Math.max(6, shooter.fireRate - 4);
      if (id === 'multishot') shooter.multiShot = Math.min(5, shooter.multiShot + 1);
      if (id === 'damage') shooter.damage += 1;
      if (id === 'heal') shooter.hp = Math.min(shooter.maxHp, shooter.hp + 35);
      if (id === 'speed') shooter.moveSpeed += 0.6;
      shooter.frozenForUpgrade = false;
      setUpgradeChoices(null);
      soundEngine.playScore();
    };

    const loop = (now: number) => {
      if (!alive) return;
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(40, Math.max(1, now - lastTime));
      lastTime = now;
      if (pausedRef.current || shooter.frozenForUpgrade) return;
      const step = Math.min(2.2, Math.max(0.25, dt / 16.67));
      frame++;
      blinkTimer += step;

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // ================= ARENA SHOOTER / SURVIVAL =================
      if (engine === 'arena_shooter' || engine === 'survival_arena') {
        // Subtle grid
        ctx.strokeStyle = 'rgba(255,255,255,0.035)';
        ctx.lineWidth = 1;
        for (let gx = 0; gx < W; gx += 40) {
          ctx.beginPath(); ctx.moveTo(gx, 34); ctx.lineTo(gx, H); ctx.stroke();
        }
        for (let gy = 34; gy < H; gy += 40) {
          ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
        }

        let mx = 0, my = 0;
        if (keys.has('w') || keys.has('arrowup')) my -= 1;
        if (keys.has('s') || keys.has('arrowdown')) my += 1;
        if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
        if (keys.has('d') || keys.has('arrowright')) mx += 1;
        if (mx && my) { mx *= 0.707; my *= 0.707; }
        shooter.x = Math.max(24, Math.min(W - 24, shooter.x + mx * shooter.moveSpeed * step));
        shooter.y = Math.max(58, Math.min(H - 24, shooter.y + my * shooter.moveSpeed * step));

        // Spawn enemies
        const spawnEvery = Math.max(18, 56 - level * 4 - diff * 5);
        spawnTimer += step;
        if (spawnTimer >= spawnEvery && shooter.enemies.length < 28 + level * 2) {
          spawnTimer = 0;
          const edge = Math.floor(Math.random() * 4);
          let ex = 0, ey = 40;
          if (edge === 0) { ex = Math.random() * W; ey = 42; }
          if (edge === 1) { ex = Math.random() * W; ey = H - 10; }
          if (edge === 2) { ex = 10; ey = 50 + Math.random() * (H - 60); }
          if (edge === 3) { ex = W - 10; ey = 50 + Math.random() * (H - 60); }
          const isHeavy = Math.random() < 0.2;
          shooter.enemies.push({
            x: ex,
            y: ey,
            hp: (isHeavy ? 4 : 1) + Math.floor(level / 2),
            maxHp: (isHeavy ? 4 : 1) + Math.floor(level / 2),
            r: isHeavy ? 18 : 12,
            sp: (isHeavy ? 1.15 : 1.75) * speedScale + level * 0.08,
            color: isHeavy ? '#f59e0b' : accent,
          });
        }

        // Fire
        shooter.fireCd -= step;
        const shouldAuto = engine === 'survival_arena' || mouse.down || keys.has(' ');
        if (shooter.fireCd <= 0 && shouldAuto) {
          let targetAngle = Math.atan2(mouse.y - shooter.y, mouse.x - shooter.x);
          if (engine === 'survival_arena' && shooter.enemies.length > 0) {
            let best = shooter.enemies[0];
            let bd = Infinity;
            for (const en of shooter.enemies) {
              const d = Math.hypot(en.x - shooter.x, en.y - shooter.y);
              if (d < bd) { bd = d; best = en; }
            }
            targetAngle = Math.atan2(best.y - shooter.y, best.x - shooter.x);
          }
          const shots = shooter.multiShot;
          for (let i = 0; i < shots; i++) {
            const off = shots === 1 ? 0 : ((i / (shots - 1)) - 0.5) * 0.34;
            shooter.bullets.push({
              x: shooter.x,
              y: shooter.y,
              vx: Math.cos(targetAngle + off) * 9.5,
              vy: Math.sin(targetAngle + off) * 9.5,
              r: 4.5,
              dmg: shooter.damage,
            });
          }
          shooter.fireCd = shooter.fireRate;
          if (engine === 'arena_shooter') soundEngine.playShoot();
        }

        // Update bullets
        for (let i = shooter.bullets.length - 1; i >= 0; i--) {
          const b = shooter.bullets[i];
          b.x += b.vx * step; b.y += b.vy * step;
          if (b.x < 0 || b.x > W || b.y < 34 || b.y > H) shooter.bullets.splice(i, 1);
          else {
            ctx.fillStyle = '#f4f4f5';
            ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
          }
        }

        // Update enemies
        for (let i = shooter.enemies.length - 1; i >= 0; i--) {
          const en = shooter.enemies[i];
          const ang = Math.atan2(shooter.y - en.y, shooter.x - en.x);
          en.x += Math.cos(ang) * en.sp * step;
          en.y += Math.sin(ang) * en.sp * step;

          // Bullet hits
          for (let j = shooter.bullets.length - 1; j >= 0; j--) {
            const b = shooter.bullets[j];
            if (Math.hypot(b.x - en.x, b.y - en.y) < en.r + b.r) {
              en.hp -= b.dmg;
              shooter.bullets.splice(j, 1);
              for (let p = 0; p < 4; p++) {
                shooter.particles.push({ x: b.x, y: b.y, vx: (Math.random() - 0.5) * 4, vy: (Math.random() - 0.5) * 4, life: 14, c: en.color });
              }
              if (en.hp <= 0) break;
            }
          }
          if (en.hp <= 0) {
            score += en.maxHp * 25;
            shooter.orbs.push({ x: en.x, y: en.y, v: 18 });
            shooter.enemies.splice(i, 1);
            soundEngine.playScore();
            onScoreRef.current(Math.floor(score), level);
            continue;
          }

          if (Math.hypot(en.x - shooter.x, en.y - shooter.y) < en.r + 14) {
            shooter.hp -= 12;
            soundEngine.playHit();
            shooter.enemies.splice(i, 1);
            if (shooter.hp <= 0) { finish(); return; }
            continue;
          }

          ctx.fillStyle = en.color;
          ctx.beginPath(); ctx.arc(en.x, en.y, en.r, 0, Math.PI * 2); ctx.fill();
          if (en.maxHp > 1) {
            ctx.fillStyle = '#000';
            ctx.fillRect(en.x - 12, en.y - en.r - 8, 24, 4);
            ctx.fillStyle = '#10b981';
            ctx.fillRect(en.x - 12, en.y - en.r - 8, 24 * Math.max(0, en.hp / en.maxHp), 4);
          }
        }

        // XP Orbs
        for (let i = shooter.orbs.length - 1; i >= 0; i--) {
          const o = shooter.orbs[i];
          const d = Math.hypot(o.x - shooter.x, o.y - shooter.y);
          if (d > 0.001 && d < 90) {
            o.x += ((shooter.x - o.x) / d) * 4 * step;
            o.y += ((shooter.y - o.y) / d) * 4 * step;
          }
          if (d < 18) {
            shooter.xp += o.v;
            shooter.orbs.splice(i, 1);
            if (shooter.xp >= shooter.xpNeed) {
              shooter.xp -= shooter.xpNeed;
              shooter.xpNeed = Math.round(shooter.xpNeed * 1.28);
              level += 1;
              if (engine === 'survival_arena') {
                shooter.frozenForUpgrade = true;
                setUpgradeChoices([
                  { id: 'firerate', label: 'Faster Fire Rate', desc: 'Shoot projectiles more rapidly.' },
                  { id: 'multishot', label: 'Extra Projectile', desc: 'Add +1 spread shot per volley.' },
                  { id: 'damage', label: 'Heavy Impact', desc: '+1 damage on every projectile.' },
                  { id: 'heal', label: 'Field Repair', desc: 'Restore +35 HP immediately.' },
                ].sort(() => Math.random() - 0.5).slice(0, 3));
              } else {
                shooter.hp = Math.min(shooter.maxHp, shooter.hp + 15);
              }
            }
            continue;
          }
          ctx.fillStyle = '#10b981';
          ctx.beginPath(); ctx.arc(o.x, o.y, 4.5, 0, Math.PI * 2); ctx.fill();
        }

        // Particles
        for (let i = shooter.particles.length - 1; i >= 0; i--) {
          const p = shooter.particles[i];
          p.x += p.vx * step; p.y += p.vy * step; p.life -= step;
          if (p.life <= 0) shooter.particles.splice(i, 1);
          else { ctx.fillStyle = p.c; ctx.globalAlpha = Math.max(0, p.life / 14); ctx.fillRect(p.x, p.y, 3, 3); ctx.globalAlpha = 1; }
        }

        // Player
        ctx.fillStyle = '#f4f4f5';
        ctx.beginPath(); ctx.arc(shooter.x, shooter.y, 13, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 3;
        ctx.stroke();

        // Horror fog overlay
        if (game.category === 'Horror Games') {
          const grad = ctx.createRadialGradient(shooter.x, shooter.y, 55, shooter.x, shooter.y, game.config.fogRadius || 160);
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(1, 'rgba(5,5,7,0.92)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 34, W, H - 34);
        }

        drawHudStrip(`SCORE ${Math.floor(score)}   LEVEL ${level}   HP ${Math.max(0, shooter.hp)}/${shooter.maxHp}   XP ${Math.floor((shooter.xp / shooter.xpNeed) * 100)}%`);
      }

      // ================= SIDE ACTION =================
      else if (engine === 'side_action') {
        runner.scroll += runner.speed * step;
        score += 0.25 * runner.speed * step;
        if (runner.invuln > 0) runner.invuln = Math.max(0, runner.invuln - step);
        levelTimer += step;
        if (levelTimer >= 420) { levelTimer = 0; level++; runner.speed = Math.min(11, runner.speed + 0.4); }

        const jumpDown = keys.has(' ') || keys.has('arrowup') || keys.has('w');
        if (jumpDown && !jumpHeld && runner.jumps < 2) {
          jumpHeld = true;
          runner.vy = -12.6;
          runner.jumps++;
          soundEngine.playTone(380, 0.06, 'sine', 0.14);
        }
        runner.vy += 0.68 * step;
        runner.y += runner.vy * step;
        if (runner.y >= 380) { runner.y = 380; runner.vy = 0; runner.jumps = 0; }

        runner.spawnCd -= step;
        if (runner.spawnCd <= 0) {
          const air = Math.random() < 0.28;
          runner.obstacles.push({
            x: W + 30,
            w: 28 + Math.random() * 22,
            h: air ? 34 : 36 + Math.random() * 34,
            air,
          });
          runner.coins.push({ x: W + 45, y: air ? 255 : 310 - Math.random() * 50, got: false });
          runner.spawnCd = Math.max(38, 86 - level * 5);
        }

        // Horizon stripes
        ctx.fillStyle = 'rgba(255,255,255,0.03)';
        for (let i = 0; i < 6; i++) {
          const hx = ((i * 190 - runner.scroll * 0.25) % (W + 190) + (W + 190)) % (W + 190) - 95;
          ctx.fillRect(hx, 230, 80, 190);
        }

        // Ground
        ctx.fillStyle = '#1f2430';
        ctx.fillRect(0, 420, W, 80);
        ctx.fillStyle = accent;
        ctx.fillRect(0, 420, W, 3);

        // Obstacles
        for (let i = runner.obstacles.length - 1; i >= 0; i--) {
          const o = runner.obstacles[i];
          o.x -= runner.speed * step;
          const oy = o.air ? 305 : 420 - o.h;
          ctx.fillStyle = o.air ? '#f59e0b' : accent;
          ctx.fillRect(o.x, oy, o.w, o.h);
          if (runner.invuln <= 0 && 120 + 28 > o.x && 120 < o.x + o.w && runner.y + 40 > oy && runner.y < oy + o.h) {
            runner.hp--;
            runner.invuln = 48;
            soundEngine.playHit();
            if (runner.hp <= 0) { finish(); return; }
          }
          if (o.x + o.w < -20) runner.obstacles.splice(i, 1);
        }

        // Coins
        for (let i = runner.coins.length - 1; i >= 0; i--) {
          const c = runner.coins[i];
          c.x -= runner.speed * step;
          if (!c.got && Math.hypot(c.x - 134, c.y - (runner.y + 20)) < 28) {
            c.got = true; score += 80; soundEngine.playScore(); onScoreRef.current(Math.floor(score), level);
          }
          if (!c.got) { ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(c.x, c.y, 9, 0, Math.PI * 2); ctx.fill(); }
          if (c.x < -20) runner.coins.splice(i, 1);
        }

        // Player
        ctx.globalAlpha = runner.invuln > 0 && Math.floor(blinkTimer) % 6 < 3 ? 0.45 : 1;
        ctx.fillStyle = '#f4f4f5';
        ctx.fillRect(120, runner.y, 28, 40);
        ctx.fillStyle = accent;
        ctx.fillRect(120, runner.y + 8, 28, 10);
        ctx.globalAlpha = 1;

        drawHudStrip(`SCORE ${Math.floor(score)}   STAGE ${level}   LIVES ${runner.hp}   SPEED ${runner.speed.toFixed(1)}x`);
      }

      // ================= GRID RUNNER (Highway) =================
      else if (engine === 'grid_runner') {
        const boost = (keys.has(' ') || keys.has('arrowup') || keys.has('w')) && highway.nitro > 1;
        if (boost) highway.nitro = Math.max(0, highway.nitro - 1.1 * step);
        else highway.nitro = Math.min(100, highway.nitro + 0.28 * step);

        const curSpeed = highway.speed * (boost ? 1.6 : 1);
        highway.scroll += curSpeed * step;
        score += curSpeed * 0.45 * step;
        if (highway.invuln > 0) highway.invuln = Math.max(0, highway.invuln - step);
        levelTimer += step;
        if (levelTimer >= 480) { levelTimer = 0; level++; highway.speed = Math.min(13, highway.speed + 0.55); }

        if (highway.steerCd > 0) highway.steerCd = Math.max(0, highway.steerCd - step);
        if (highway.steerCd === 0) {
          if (keys.has('arrowleft') || keys.has('a')) { highway.lane = Math.max(0, highway.lane - 1); highway.steerCd = 9; }
          if (keys.has('arrowright') || keys.has('d')) { highway.lane = Math.min(lanes - 1, highway.lane + 1); highway.steerCd = 9; }
        }
        const laneW = roadW / lanes;
        highway.targetX = roadX + highway.lane * laneW + laneW / 2;
        highway.x += (highway.targetX - highway.x) * (1 - Math.pow(1 - 0.28, step));

        // Road surface
        ctx.fillStyle = '#1b1f27';
        ctx.fillRect(roadX, 34, roadW, H - 34);
        ctx.fillStyle = accent;
        ctx.fillRect(roadX - 6, 34, 6, H - 34);
        ctx.fillRect(roadX + roadW, 34, 6, H - 34);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 2;
        ctx.setLineDash([28, 22]);
        ctx.lineDashOffset = -highway.scroll;
        for (let l = 1; l < lanes; l++) {
          ctx.beginPath(); ctx.moveTo(roadX + l * laneW, 34); ctx.lineTo(roadX + l * laneW, H); ctx.stroke();
        }
        ctx.setLineDash([]);

        spawnTimer += step;
        const trafficEvery = Math.max(20, 44 - level * 2);
        if (spawnTimer >= trafficEvery) {
          spawnTimer = 0;
          highway.traffic.push({
            lane: Math.floor(Math.random() * lanes),
            y: -60,
            w: 44,
            h: 72,
            sp: curSpeed * (0.42 + Math.random() * 0.28),
            c: ['#64748b', '#475569', '#d97706', '#3b82f6'][Math.floor(Math.random() * 4)],
          });
        }
        pickupTimer += step;
        if (pickupTimer >= 160) {
          pickupTimer = 0;
          highway.pickups.push({ lane: Math.floor(Math.random() * lanes), y: -20, got: false });
        }

        for (let i = highway.traffic.length - 1; i >= 0; i--) {
          const t = highway.traffic[i];
          t.y += t.sp * step;
          const tx = roadX + t.lane * laneW + laneW / 2 - t.w / 2;
          ctx.fillStyle = t.c;
          ctx.fillRect(tx, t.y, t.w, t.h);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(tx + 6, t.y + 12, t.w - 12, 16);
          if (highway.invuln <= 0 && Math.abs(highway.x - (tx + t.w / 2)) < 36 && Math.abs(398 - (t.y + t.h / 2)) < 58) {
            highway.hp--;
            highway.invuln = 55;
            soundEngine.playHit();
            highway.traffic.splice(i, 1);
            if (highway.hp <= 0) { finish(); return; }
            continue;
          }
          if (t.y > H + 80) highway.traffic.splice(i, 1);
        }

        for (let i = highway.pickups.length - 1; i >= 0; i--) {
          const p = highway.pickups[i];
          p.y += curSpeed * 0.7 * step;
          const px = roadX + p.lane * laneW + laneW / 2;
          if (!p.got && Math.hypot(px - highway.x, p.y - 398) < 34) {
            p.got = true; score += 150; highway.nitro = Math.min(100, highway.nitro + 30); soundEngine.playScore(); onScoreRef.current(Math.floor(score), level);
          }
          if (!p.got) { ctx.fillStyle = '#10b981'; ctx.beginPath(); ctx.arc(px, p.y, 10, 0, Math.PI * 2); ctx.fill(); }
          if (p.y > H + 30) highway.pickups.splice(i, 1);
        }

        // Player car
        ctx.globalAlpha = highway.invuln > 0 && Math.floor(blinkTimer) % 6 < 3 ? 0.45 : 1;
        ctx.fillStyle = accent;
        ctx.fillRect(highway.x - 22, 362, 44, 72);
        ctx.fillStyle = '#f4f4f5';
        ctx.fillRect(highway.x - 16, 378, 32, 18);
        if (boost) { ctx.fillStyle = '#f59e0b'; ctx.fillRect(highway.x - 10, 434, 20, 14 + Math.random() * 12); }
        ctx.globalAlpha = 1;

        drawHudStrip(`SCORE ${Math.floor(score)}   LAP ${level}   SPEED ${Math.round(curSpeed * 28)} KM/H   NITRO ${Math.round(highway.nitro)}%   HULL ${highway.hp}`);
      }

      // ================= BIKE STUNT =================
      else if (engine === 'bike_stunt') {
        const throttle = keys.has('arrowright') || keys.has('d') || keys.has('w');
        const brake = keys.has('arrowleft') || keys.has('a');
        if (throttle) bike.speed = Math.min(9.5, bike.speed + 0.14 * step);
        else if (brake) bike.speed = Math.max(1.8, bike.speed - 0.18 * step);
        else bike.speed = Math.max(3.2, bike.speed - 0.03 * step);

        bike.worldX += bike.speed * step;
        score += bike.speed * 0.25 * step;
        const groundY = terrainY(bike.worldX + bike.x);
        const slope = Math.atan2(terrainY(bike.worldX + bike.x + 16) - terrainY(bike.worldX + bike.x - 16), 32);

        if (bike.y < groundY - 6) {
          bike.airborne = true;
          bike.vy += 0.42 * step;
          if (keys.has('arrowleft') || keys.has('a')) bike.angVel -= 0.012 * step;
          if (keys.has('arrowright') || keys.has('d')) bike.angVel += 0.012 * step;
          bike.angle += bike.angVel * step;
          bike.airSpin += Math.abs(bike.angVel * step);
        } else {
          if (bike.airborne && bike.airSpin > 4.2) {
            bike.stunts++; score += 350; soundEngine.playScore(); onScoreRef.current(Math.floor(score), level);
          }
          bike.airborne = false;
          bike.airSpin = 0;
          bike.y = groundY - 6;
          bike.vy = slope * bike.speed * 0.85;
          if (Math.sin(bike.worldX * 0.0085) < -0.7 && bike.speed > 5.8) bike.vy = -8.5;
          bike.angle += (slope - bike.angle) * (1 - Math.pow(1 - 0.22, step));
          bike.angVel *= Math.pow(0.8, step);
        }
        bike.y += bike.vy * step;
        levelTimer += step;
        if (levelTimer >= 450) { levelTimer = 0; level++; }

        // Terrain fill
        ctx.beginPath();
        ctx.moveTo(0, H);
        for (let sx = 0; sx <= W; sx += 12) ctx.lineTo(sx, terrainY(bike.worldX + sx));
        ctx.lineTo(W, H);
        ctx.closePath();
        ctx.fillStyle = '#1f242e';
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 4;
        ctx.beginPath();
        for (let sx = 0; sx <= W; sx += 12) {
          const sy = terrainY(bike.worldX + sx);
          if (sx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        }
        ctx.stroke();

        // Draw dirtbike
        ctx.save();
        ctx.translate(bike.x, bike.y - 14);
        ctx.rotate(bike.angle);
        ctx.strokeStyle = '#f4f4f5'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(-20, 12, 12, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(22, 12, 12, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = accent; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(-20, 12); ctx.lineTo(0, -2); ctx.lineTo(22, 12); ctx.moveTo(0, -2); ctx.lineTo(14, -14); ctx.stroke();
        ctx.fillStyle = '#f4f4f5'; ctx.beginPath(); ctx.arc(8, -22, 6, 0, Math.PI * 2); ctx.fill();
        ctx.restore();

        drawHudStrip(`SCORE ${Math.floor(score)}   STAGE ${level}   STUNTS ${bike.stunts}   SPEED ${Math.round(bike.speed * 18)} KM/H`);
      }

      // ================= DRIFT CIRCUIT =================
      else if (engine === 'drift_circuit') {
        const up = keys.has('arrowup') || keys.has('w');
        const down = keys.has('arrowdown') || keys.has('s');
        const left = keys.has('arrowleft') || keys.has('a');
        const right = keys.has('arrowright') || keys.has('d');
        if (up) drift.speed = Math.min(5.6 * speedScale, drift.speed + 0.16 * step);
        else if (down) drift.speed = Math.max(-2, drift.speed - 0.14 * step);
        else drift.speed *= Math.pow(0.97, step);

        const turn = (right ? 1 : 0) - (left ? 1 : 0);
        drift.angle += turn * 0.055 * (Math.abs(drift.speed) > 0.3 ? 1 : 0.25) * step;
        const grip = 1 - Math.pow(1 - 0.14, step);
        drift.vx += (Math.cos(drift.angle) * drift.speed - drift.vx) * grip;
        drift.vy += (Math.sin(drift.angle) * drift.speed - drift.vy) * grip;
        drift.x = Math.max(48, Math.min(W - 48, drift.x + drift.vx * step));
        drift.y = Math.max(66, Math.min(H - 42, drift.y + drift.vy * step));

        if (Math.abs(turn) > 0 && Math.abs(drift.speed) > 3) {
          drift.skids.push({ x: drift.x, y: drift.y, a: drift.angle });
          if (drift.skids.length > 90) drift.skids.shift();
          score += 0.6 * step;
        }

        // Track oval
        ctx.strokeStyle = '#202631';
        ctx.lineWidth = 104;
        ctx.beginPath(); ctx.ellipse(W / 2, H / 2 + 12, 260, 152, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 2;
        ctx.setLineDash([12, 12]);
        ctx.beginPath(); ctx.ellipse(W / 2, H / 2 + 12, 260, 152, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);

        // Skid marks
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        drift.skids.forEach((s) => ctx.fillRect(s.x - 2, s.y - 2, 4, 4));

        // Checkpoint
        const cp = drift.checkpoints[drift.cp];
        ctx.strokeStyle = accent; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(cp.x, cp.y, 26, 0, Math.PI * 2); ctx.stroke();
        if (Math.hypot(drift.x - cp.x, drift.y - cp.y) < 42) {
          drift.cp = (drift.cp + 1) % drift.checkpoints.length;
          score += 120;
          if (drift.cp === 0) { drift.lap++; level = drift.lap; }
          soundEngine.playScore();
          onScoreRef.current(Math.floor(score), level);
        }

        // Car
        ctx.save();
        ctx.translate(drift.x, drift.y);
        ctx.rotate(drift.angle);
        ctx.fillStyle = accent; ctx.fillRect(-18, -10, 36, 20);
        ctx.fillStyle = '#f4f4f5'; ctx.fillRect(-2, -7, 12, 14);
        ctx.restore();

        drawHudStrip(`SCORE ${Math.floor(score)}   LAP ${drift.lap}   GATE ${drift.cp + 1}/4   SPEED ${Math.round(Math.abs(drift.speed) * 32)} KM/H`);
      }

      // ================= BRICK BREAKER =================
      else if (engine === 'brick_breaker') {
        if (keys.has('arrowleft') || keys.has('a')) paddle.x -= 8 * step;
        else if (keys.has('arrowright') || keys.has('d')) paddle.x += 8 * step;
        else paddle.x += (mouse.x - paddle.w / 2 - paddle.x) * (1 - Math.pow(1 - 0.25, step));
        paddle.x = Math.max(12, Math.min(W - paddle.w - 12, paddle.x));

        const minVy = 1.8 * speedScale;
        const maxVx = 6.5 * speedScale;
        for (let i = balls.length - 1; i >= 0; i--) {
          const b = balls[i];
          b.x += b.vx * step; b.y += b.vy * step;
          if (b.x - b.r < 0) { b.x = b.r; b.vx = Math.abs(b.vx); soundEngine.playTone(300, 0.04); }
          else if (b.x + b.r > W) { b.x = W - b.r; b.vx = -Math.abs(b.vx); soundEngine.playTone(300, 0.04); }
          if (b.y - b.r < 34) { b.y = 34 + b.r; b.vy = Math.abs(b.vy); soundEngine.playTone(300, 0.04); }
          if (b.vy > 0 && b.y + b.r >= 444 && b.y - b.r <= 458 && b.x >= paddle.x && b.x <= paddle.x + paddle.w) {
            const rel = ((b.x - paddle.x) / paddle.w) - 0.5;
            b.vx = Math.max(-maxVx, Math.min(maxVx, rel * 9 * speedScale));
            b.vy = -Math.max(minVy, Math.abs(b.vy));
            b.y = 444 - b.r;
            soundEngine.playTone(460, 0.06);
          }
          if (Math.abs(b.vy) < minVy) {
            b.vy = b.vy < 0 ? -minVy : minVy;
          }
          for (let j = bricks.length - 1; j >= 0; j--) {
            const br = bricks[j];
            if (b.x + b.r > br.x && b.x - b.r < br.x + br.w && b.y + b.r > br.y && b.y - b.r < br.y + br.h) {
              br.hp--; b.vy *= -1;
              if (br.hp <= 0) { bricks.splice(j, 1); score += 50; soundEngine.playScore(); onScoreRef.current(Math.floor(score), level); }
              else soundEngine.playTone(360, 0.04);
              break;
            }
          }
          if (b.y > H + 12) {
            paddle.lives--;
            if (paddle.lives <= 0) { finish(); return; }
            b.x = paddle.x + paddle.w / 2; b.y = 400; b.vx = 3.6 * speedScale; b.vy = -4.8 * speedScale;
            soundEngine.playHit();
          }
          ctx.fillStyle = '#f4f4f5';
          ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
        }
        if (bricks.length === 0) { level++; score += 300; initBricks(); soundEngine.playWin(); }

        bricks.forEach((br) => {
          ctx.fillStyle = br.hp === 3 ? '#f59e0b' : br.hp === 2 ? accent : '#3b82f6';
          ctx.fillRect(br.x, br.y, br.w, br.h);
        });
        ctx.fillStyle = '#f4f4f5';
        ctx.fillRect(paddle.x, 444, paddle.w, 12);
        drawHudStrip(`SCORE ${Math.floor(score)}   LEVEL ${level}   BRICKS ${bricks.length}   LIVES ${paddle.lives}`);
      }

      // ================= SNAKE NIBBLER =================
      else if (engine === 'snake_nibbler') {
        if ((keys.has('arrowup') || keys.has('w')) && snake.dir.y === 0) snake.nextDir = { x: 0, y: -1 };
        if ((keys.has('arrowdown') || keys.has('s')) && snake.dir.y === 0) snake.nextDir = { x: 0, y: 1 };
        if ((keys.has('arrowleft') || keys.has('a')) && snake.dir.x === 0) snake.nextDir = { x: -1, y: 0 };
        if ((keys.has('arrowright') || keys.has('d')) && snake.dir.x === 0) snake.nextDir = { x: 1, y: 0 };

        snake.tick += step;
        if (snake.tick >= snake.stepEvery) {
          snake.tick -= snake.stepEvery;
          snake.dir = snake.nextDir;
          let nx = snake.body[0].x + snake.dir.x;
          let ny = snake.body[0].y + snake.dir.y;
          if (snake.wrap) {
            nx = (nx + cols) % cols; ny = (ny + rows) % rows;
          } else if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) {
            finish(); return;
          }
          if (snake.body.some((s) => s.x === nx && s.y === ny)) { finish(); return; }
          snake.body.unshift({ x: nx, y: ny });
          if (nx === snake.food.x && ny === snake.food.y) {
            score += 60; level = 1 + Math.floor(score / 300);
            const occupied = new Set(snake.body.map((s) => `${s.x},${s.y}`));
            const freeCells: { x: number; y: number }[] = [];
            for (let cx = 0; cx < cols; cx++) {
              for (let cy = 0; cy < rows; cy++) {
                if (!occupied.has(`${cx},${cy}`)) freeCells.push({ x: cx, y: cy });
              }
            }
            if (freeCells.length > 0) {
              snake.food = freeCells[Math.floor(Math.random() * freeCells.length)];
            } else {
              soundEngine.playWin();
              finish();
              return;
            }
            soundEngine.playScore(); onScoreRef.current(Math.floor(score), level);
          } else {
            snake.body.pop();
          }
        }

        ctx.strokeStyle = 'rgba(255,255,255,0.03)';
        for (let x = 0; x < W; x += cell) { ctx.beginPath(); ctx.moveTo(x, 34); ctx.lineTo(x, H); ctx.stroke(); }
        for (let y = 34; y < H; y += cell) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

        ctx.fillStyle = '#f59e0b';
        ctx.beginPath(); ctx.arc(snake.food.x * cell + cell / 2, 34 + snake.food.y * cell + cell / 2, cell * 0.36, 0, Math.PI * 2); ctx.fill();
        snake.body.forEach((s, i) => {
          ctx.fillStyle = i === 0 ? '#f4f4f5' : accent;
          ctx.fillRect(s.x * cell + 2, 34 + s.y * cell + 2, cell - 4, cell - 4);
        });
        drawHudStrip(`SCORE ${Math.floor(score)}   LENGTH ${snake.body.length}   LEVEL ${level}   MODE ${snake.wrap ? 'WRAP' : 'WALLS'}`);
      }

      // ================= ASTEROID VECTOR =================
      else if (engine === 'asteroid_vector') {
        if (keys.has('arrowleft') || keys.has('a')) ship.angle -= 0.085 * step;
        if (keys.has('arrowright') || keys.has('d')) ship.angle += 0.085 * step;
        if (keys.has('arrowup') || keys.has('w')) {
          ship.vx += Math.cos(ship.angle) * 0.2 * step;
          ship.vy += Math.sin(ship.angle) * 0.2 * step;
        }
        const drag = Math.pow(0.985, step);
        ship.vx *= drag; ship.vy *= drag;
        ship.x = (ship.x + ship.vx * step + W) % W;
        ship.y = (ship.y + ship.vy * step + H) % H;
        if (ship.invuln > 0) ship.invuln = Math.max(0, ship.invuln - step);
        if (ship.cd > 0) ship.cd = Math.max(0, ship.cd - step);
        if (keys.has(' ') && ship.cd <= 0) {
          ship.bullets.push({ x: ship.x, y: ship.y, vx: Math.cos(ship.angle) * 9, vy: Math.sin(ship.angle) * 9, ttl: 55 });
          ship.cd = 10; soundEngine.playShoot();
        }
        for (let i = ship.bullets.length - 1; i >= 0; i--) {
          const b = ship.bullets[i];
          b.x = (b.x + b.vx * step + W) % W; b.y = (b.y + b.vy * step + H) % H; b.ttl -= step;
          if (b.ttl <= 0) { ship.bullets.splice(i, 1); continue; }
          ctx.fillStyle = accent; ctx.fillRect(b.x - 2, b.y - 2, 4, 4);
        }
        for (let i = ship.rocks.length - 1; i >= 0; i--) {
          const r = ship.rocks[i];
          r.x = (r.x + r.vx * step + W) % W; r.y = (r.y + r.vy * step + H) % H;
          ctx.strokeStyle = 'rgba(244,244,245,0.7)'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
          let hitRock = false;
          for (let j = ship.bullets.length - 1; j >= 0; j--) {
            const b = ship.bullets[j];
            if (Math.hypot(b.x - r.x, b.y - r.y) < r.r) {
              ship.bullets.splice(j, 1); ship.rocks.splice(i, 1);
              hitRock = true;
              score += 75; soundEngine.playScore(); onScoreRef.current(Math.floor(score), level);
              if (r.r > 16) {
                ship.rocks.push({ x: r.x, y: r.y, vx: -r.vy, vy: r.vx, r: r.r * 0.58 });
                ship.rocks.push({ x: r.x, y: r.y, vx: r.vy, vy: -r.vx, r: r.r * 0.58 });
              }
              break;
            }
          }
          if (hitRock) continue;
          if (ship.invuln <= 0 && Math.hypot(ship.x - r.x, ship.y - r.y) < r.r + 12) {
            ship.lives--; ship.invuln = 90; soundEngine.playHit();
            if (ship.lives <= 0) { finish(); return; }
          }
        }
        if (ship.rocks.length === 0) { level++; spawnRocks(4 + level); soundEngine.playWin(); }
        ctx.save(); ctx.translate(ship.x, ship.y); ctx.rotate(ship.angle);
        ctx.strokeStyle = ship.invuln > 0 && Math.floor(blinkTimer) % 6 < 3 ? 'rgba(255,255,255,0.35)' : '#f4f4f5';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-11, -10); ctx.lineTo(-7, 0); ctx.lineTo(-11, 10); ctx.closePath(); ctx.stroke();
        ctx.restore();
        drawHudStrip(`SCORE ${Math.floor(score)}   WAVE ${level}   ROCKS ${ship.rocks.length}   LIVES ${ship.lives}`);
      }

      // ================= MAZE ESCAPE =================
      else if (engine === 'maze_escape') {
        const sprint = keys.has('shift') && explorer.stamina > 1;
        if (sprint) explorer.stamina = Math.max(0, explorer.stamina - 0.8 * step);
        else explorer.stamina = Math.min(100, explorer.stamina + 0.3 * step);
        const mv = (sprint ? 3.8 : 2.5) * speedScale * step;
        let dx = 0, dy = 0;
        if (keys.has('w') || keys.has('arrowup')) dy -= mv;
        if (keys.has('s') || keys.has('arrowdown')) dy += mv;
        if (keys.has('a') || keys.has('arrowleft')) dx -= mv;
        if (keys.has('d') || keys.has('arrowright')) dx += mv;
        if (dx && canWalkMaze(explorer.x + dx, explorer.y)) explorer.x += dx;
        if (dy && canWalkMaze(explorer.x, explorer.y + dy)) explorer.y += dy;
        if (explorer.invuln > 0) explorer.invuln = Math.max(0, explorer.invuln - step);

        // Draw maze
        for (let r = 0; r < mRows; r++) {
          for (let c = 0; c < mCols; c++) {
            if (maze[r][c] === 1) {
              ctx.fillStyle = '#232833';
              ctx.fillRect(mOx + c * mTile, mOy + r * mTile, mTile - 1, mTile - 1);
            }
          }
        }
        // Exit door
        const gotAll = mazeKeys.every((k) => k.got);
        const exitX = mOx + (mCols - 1.5) * mTile;
        const exitY = mOy + (mRows - 1.5) * mTile;
        ctx.fillStyle = gotAll ? '#10b981' : '#52525b';
        ctx.fillRect(exitX - 16, exitY - 16, 32, 32);
        if (gotAll && Math.hypot(explorer.x - exitX, explorer.y - exitY) < 22) {
          score += 500; level++; soundEngine.playWin(); onScoreRef.current(Math.floor(score), level);
          explorer.x = mOx + 1.5 * mTile; explorer.y = mOy + 1.5 * mTile;
          mazeKeys.forEach((k) => (k.got = false));
        }

        // Keys
        mazeKeys.forEach((k) => {
          const kx = mOx + (k.x + 0.5) * mTile;
          const ky = mOy + (k.y + 0.5) * mTile;
          if (!k.got && Math.hypot(explorer.x - kx, explorer.y - ky) < 22) {
            k.got = true; score += 150; soundEngine.playScore(); onScoreRef.current(Math.floor(score), level);
          }
          if (!k.got) { ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(kx, ky, 8, 0, Math.PI * 2); ctx.fill(); }
        });

        // Hunters
        for (const en of explorer.enemies) {
          const evx = en.vx * step;
          const evy = en.vy * step;
          if (!canWalkMaze(en.x + evx, en.y)) en.vx *= -1;
          else en.x += evx;
          if (!canWalkMaze(en.x, en.y + evy)) en.vy *= -1;
          else en.y += evy;
          ctx.fillStyle = accent;
          ctx.beginPath(); ctx.arc(en.x, en.y, 11, 0, Math.PI * 2); ctx.fill();
          if (explorer.invuln <= 0 && Math.hypot(en.x - explorer.x, en.y - explorer.y) < 22) {
            explorer.hp--; explorer.invuln = 60; soundEngine.playHit();
            if (explorer.hp <= 0) { finish(); return; }
          }
        }

        // Player
        ctx.fillStyle = '#f4f4f5';
        ctx.beginPath(); ctx.arc(explorer.x, explorer.y, 10, 0, Math.PI * 2); ctx.fill();

        // Lantern darkness for Horror Games
        if (game.category === 'Horror Games') {
          const grad = ctx.createRadialGradient(explorer.x, explorer.y, 35, explorer.x, explorer.y, game.config.fogRadius || 135);
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(1, 'rgba(0,0,0,0.94)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 34, W, H - 34);
        }

        drawHudStrip(`SCORE ${Math.floor(score)}   KEYS ${mazeKeys.filter((k) => k.got).length}/3   HP ${explorer.hp}   STAMINA ${Math.round(explorer.stamina)}%`);
      }
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      alive = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      canvas.removeEventListener('mousemove', handleMouseMove);
      canvas.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [game.id, restartKey]);

  return (
    <div className="relative w-full h-full flex items-center justify-center bg-[#090b0f]">
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="w-full h-full max-w-full max-h-full object-contain rounded-lg cursor-crosshair"
      />
      {upgradeChoices && (
        <div className="absolute inset-0 bg-black/80 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#151921] border border-white/10 rounded-xl p-6 text-center">
            <h3 className="text-xl font-semibold text-white">Level Up — Choose an Upgrade</h3>
            <div className="mt-4 grid gap-3">
              {upgradeChoices.map((u) => (
                <button
                  key={u.id}
                  onClick={() => upgradePickRef.current?.(u.id)}
                  className="text-left p-4 rounded-lg bg-[#1b202b] hover:bg-rose-600/20 border border-white/10 hover:border-rose-500/60 transition-colors"
                >
                  <div className="text-sm font-semibold text-white">{u.label}</div>
                  <div className="text-xs text-zinc-400 mt-0.5">{u.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
