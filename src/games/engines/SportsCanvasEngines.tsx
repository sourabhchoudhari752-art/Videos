import React, { useEffect, useRef, useState } from 'react';
import type { EngineCallbacks } from './ArcadeCanvasEngines';
import { soundEngine } from '../../lib/sound';

const W = 800;
const H = 500;

export const SportsCanvasEngine: React.FC<EngineCallbacks> = ({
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

  const [shotType, setShotType] = useState<'drive' | 'loft' | 'cut'>('drive');
  const shotTypeRef = useRef<'drive' | 'loft' | 'cut'>('drive');
  shotTypeRef.current = shotType;

  const cricketSwingRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const accent = game.accent || '#10B981';
    const speedScale = game.config.speed || 1;
    let rafId = 0;
    let alive = true;
    let score = 0;
    let level = 1;
    let lastTime = performance.now();
    let endTimer: ReturnType<typeof setTimeout> | null = null;

    const keys = new Set<string>();
    const mouse = { x: W / 2, y: H / 2 };

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      keys.add(e.key.toLowerCase());
      if (game.engine === 'cricket_master' && e.key === ' ') {
        cricketSwingRef.current?.();
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    const handleMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * W;
      mouse.y = ((e.clientY - rect.top) / rect.height) * H;
    };

    // ---------- 1. CRICKET MASTER ----------
    const totalBalls = (game.config.overs || 3) * 6;
    const cricket = {
      runs: 0,
      wickets: 0,
      maxWickets: 3,
      balls: 0,
      target: totalBalls * 2 + 6,
      phase: 'runup' as 'runup' | 'delivery' | 'result',
      ballY: 110,
      ballX: W / 2,
      ballSpeed: 5.2 * speedScale,
      deliveryType: 'Fast Seam',
      swingWindow: false,
      swung: false,
      resultText: 'Press SPACE or Swing as the ball hits the crease!',
      timer: 45,
    };

    const triggerSwing = () => {
      if (game.engine !== 'cricket_master' || cricket.phase !== 'delivery' || cricket.swung) return;
      cricket.swung = true;
      const distFromCrease = Math.abs(cricket.ballY - 375);
      cricket.balls++;
      let gained = 0;
      const shot = shotTypeRef.current;

      if (distFromCrease < 22) {
        gained = shot === 'loft' ? 6 : 4;
        cricket.resultText = gained === 6 ? 'MAXIMUM! SIX!' : 'CRISP BOUNDARY! FOUR!';
        soundEngine.playWin();
      } else if (distFromCrease < 48) {
        gained = shot === 'cut' ? 3 : 2;
        cricket.resultText = `Well timed! +${gained} runs`;
        soundEngine.playScore();
      } else if (distFromCrease < 78) {
        gained = 1;
        cricket.resultText = 'Single taken.';
        soundEngine.playTone(420, 0.08);
      } else {
        cricket.wickets++;
        cricket.resultText = 'BOWLED! Early/late swing.';
        soundEngine.playHit();
      }
      cricket.runs += gained;
      score = cricket.runs * 10;
      onScoreRef.current(score, Math.floor(cricket.balls / 6) + 1);
      cricket.phase = 'result';
      cricket.timer = 55;
    };
    cricketSwingRef.current = triggerSwing;

    // ---------- 2. FOOTBALL STRIKER ----------
    const maxShots = game.config.shots || 7;
    const fb = {
      goals: 0,
      shotsLeft: maxShots,
      keeperX: W / 2,
      keeperDir: 1,
      keeperSpeed: 3.1 * speedScale,
      ball: { active: false, x: W / 2, y: 420, tx: W / 2, ty: 160, t: 0, saved: false },
      banner: 'Move cursor inside goal & click to kick!',
      bannerTimer: 0,
    };

    const handleClick = () => {
      if (game.engine === 'cricket_master') {
        triggerSwing();
        return;
      }
      if (game.engine === 'football_striker' && !fb.ball.active && fb.shotsLeft > 0) {
        fb.ball.active = true;
        fb.ball.x = W / 2;
        fb.ball.y = 420;
        fb.ball.tx = Math.max(175, Math.min(625, mouse.x));
        fb.ball.ty = Math.max(105, Math.min(260, mouse.y));
        fb.ball.t = 0;
        fb.shotsLeft--;
        soundEngine.playTone(220, 0.09, 'triangle', 0.25);
      }
    };

    // ---------- 3. SPORTS RALLY ----------
    const rally = {
      pY: H / 2 - 44,
      aiY: H / 2 - 44,
      pScore: 0,
      aiScore: 0,
      bx: W / 2,
      by: H / 2,
      vx: 5.5 * speedScale,
      vy: 3.2 * speedScale,
      winScore: 7,
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    canvas.addEventListener('mousemove', handleMove);
    canvas.addEventListener('mousedown', handleClick);

    const drawHud = (txt: string) => {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, W, 34);
      ctx.fillStyle = '#f4f4f5';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText(txt, 16, 22);
    };

    const loop = (now: number) => {
      if (!alive) return;
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(40, Math.max(1, now - lastTime));
      lastTime = now;
      if (pausedRef.current) return;
      const step = Math.min(2.2, Math.max(0.25, dt / 16.67));

      // ===== CRICKET =====
      if (game.engine === 'cricket_master') {
        ctx.fillStyle = '#0f281c';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(255,255,255,0.1)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(W / 2, 275, 350, 190, 0, 0, Math.PI * 2); ctx.stroke();

        // Pitch
        ctx.fillStyle = '#8d7452';
        ctx.beginPath(); ctx.moveTo(350, 95); ctx.lineTo(450, 95); ctx.lineTo(490, 445); ctx.lineTo(310, 445); ctx.closePath(); ctx.fill();
        // Crease & sweet spot
        ctx.fillStyle = 'rgba(16,185,129,0.22)';
        ctx.fillRect(320, 352, 160, 46);
        ctx.strokeStyle = '#f4f4f5'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(315, 385); ctx.lineTo(485, 385); ctx.stroke();
        // Stumps
        ctx.fillStyle = '#f59e0b';
        [386, 400, 414].forEach((sx) => ctx.fillRect(sx - 2, 92, 4, 28));
        [382, 400, 418].forEach((sx) => ctx.fillRect(sx - 2, 405, 4, 34));

        if (cricket.phase === 'runup') {
          cricket.timer -= step;
          if (cricket.timer <= 0) {
            cricket.phase = 'delivery';
            cricket.ballY = 108;
            cricket.ballX = W / 2 + (Math.random() - 0.5) * 28;
            const types = [
              { n: 'Fast Seam', s: 6.2 * speedScale },
              { n: 'Off Spin', s: 4.5 * speedScale },
              { n: 'Yorker', s: 7.0 * speedScale },
            ];
            const pick = types[Math.floor(Math.random() * types.length)];
            cricket.deliveryType = pick.n;
            cricket.ballSpeed = pick.s;
            cricket.swung = false;
          }
        } else if (cricket.phase === 'delivery') {
          cricket.ballY += cricket.ballSpeed * step;
          if (cricket.ballY > 445 && !cricket.swung) {
            cricket.balls++; cricket.wickets++;
            cricket.resultText = 'Missed delivery! Dot/Wicket.';
            soundEngine.playHit();
            cricket.phase = 'result'; cricket.timer = 50;
          }
        } else if (cricket.phase === 'result') {
          cricket.timer -= step;
          if (cricket.timer <= 0) {
            if (cricket.wickets >= cricket.maxWickets || cricket.balls >= totalBalls || cricket.runs >= cricket.target) {
              alive = false;
              soundEngine.playWin();
              onGameOverRef.current(cricket.runs * 10, level);
              return;
            }
            cricket.phase = 'runup';
            cricket.timer = 35;
          }
        }

        // Ball
        const ballScale = 0.5 + (cricket.ballY - 95) / 360;
        ctx.fillStyle = '#e11d48';
        ctx.beginPath(); ctx.arc(cricket.ballX, cricket.ballY, 7 + ballScale * 8, 0, Math.PI * 2); ctx.fill();
        // Banner
        ctx.fillStyle = '#f4f4f5'; ctx.font = '600 18px "Outfit", sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(cricket.resultText, W / 2, 66);
        ctx.font = '500 12px "JetBrains Mono", monospace'; ctx.fillStyle = '#d4d4d8';
        ctx.fillText(`Delivery: ${cricket.deliveryType}   Target: ${cricket.target}`, W / 2, 474);
        ctx.textAlign = 'left';

        const ov = `${Math.floor(cricket.balls / 6)}.${cricket.balls % 6}`;
        drawHud(`SCORE ${cricket.runs}/${cricket.wickets}   OVERS ${ov}/${game.config.overs || 3}   TARGET ${cricket.target}`);
      }

      // ===== FOOTBALL STRIKER =====
      else if (game.engine === 'football_striker') {
        ctx.fillStyle = '#0d261a';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#102e20';
        for (let y = 260; y < H; y += 44) ctx.fillRect(0, y, W, 22);

        // Goal Frame
        ctx.strokeStyle = '#f4f4f5'; ctx.lineWidth = 6;
        ctx.strokeRect(160, 92, 480, 178);
        ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
        for (let gx = 190; gx < 640; gx += 30) { ctx.beginPath(); ctx.moveTo(gx, 92); ctx.lineTo(gx, 270); ctx.stroke(); }
        for (let gy = 122; gy < 270; gy += 30) { ctx.beginPath(); ctx.moveTo(160, gy); ctx.lineTo(640, gy); ctx.stroke(); }

        // Keeper movement
        fb.keeperX += fb.keeperDir * fb.keeperSpeed * step;
        if (fb.keeperX > 590) { fb.keeperX = 590; fb.keeperDir = -1; }
        else if (fb.keeperX < 210) { fb.keeperX = 210; fb.keeperDir = 1; }
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(fb.keeperX - 28, 178, 56, 86);
        ctx.fillStyle = '#f4f4f5';
        ctx.beginPath(); ctx.arc(fb.keeperX, 166, 14, 0, Math.PI * 2); ctx.fill();

        // Aim reticle
        if (!fb.ball.active && fb.shotsLeft > 0) {
          const ax = Math.max(175, Math.min(625, mouse.x));
          const ay = Math.max(105, Math.min(260, mouse.y));
          ctx.strokeStyle = accent; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(ax, ay, 16, 0, Math.PI * 2); ctx.stroke();
        }

        if (fb.ball.active) {
          fb.ball.t += 0.065 * step;
          const t = Math.min(1, fb.ball.t);
          const bx = W / 2 + (fb.ball.tx - W / 2) * t + Math.sin(t * Math.PI) * 24;
          const by = 420 + (fb.ball.ty - 420) * t;
          const r = 18 - t * 8;
          ctx.fillStyle = '#f4f4f5'; ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill();
          if (t >= 1) {
            fb.ball.active = false;
            const saved = Math.abs(fb.ball.tx - fb.keeperX) < 52;
            if (saved) { fb.banner = 'SAVED BY GOALKEEPER!'; soundEngine.playHit(); }
            else { fb.goals++; score = fb.goals * 150; fb.banner = 'GOAL! TOP FINISH!'; soundEngine.playWin(); onScoreRef.current(score, level); }
            fb.bannerTimer = 55;
            if (fb.shotsLeft <= 0) {
              if (endTimer) clearTimeout(endTimer);
              endTimer = setTimeout(() => { if (alive) { alive = false; onGameOverRef.current(score, 1); } }, 650);
            }
          }
        } else {
          ctx.fillStyle = '#f4f4f5'; ctx.beginPath(); ctx.arc(W / 2, 420, 18, 0, Math.PI * 2); ctx.fill();
        }

        ctx.fillStyle = '#f4f4f5'; ctx.font = '600 18px "Outfit", sans-serif'; ctx.textAlign = 'center';
        ctx.fillText(fb.banner, W / 2, 68); ctx.textAlign = 'left';
        drawHud(`GOALS ${fb.goals}   SHOTS LEFT ${fb.shotsLeft}/${maxShots}   SCORE ${score}`);
      }

      // ===== SPORTS RALLY =====
      else {
        const mode = game.config.sportMode || 'hockey';
        ctx.fillStyle = mode === 'hockey' ? '#101826' : '#0f2419';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 2;
        ctx.setLineDash([10, 10]); ctx.beginPath(); ctx.moveTo(W / 2, 34); ctx.lineTo(W / 2, H); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(W / 2, H / 2 + 17, 54, 0, Math.PI * 2); ctx.stroke();

        if (keys.has('w') || keys.has('arrowup')) rally.pY -= 7 * step;
        else if (keys.has('s') || keys.has('arrowdown')) rally.pY += 7 * step;
        else rally.pY += (mouse.y - 44 - rally.pY) * (1 - Math.pow(1 - 0.22, step));
        rally.pY = Math.max(40, Math.min(H - 96, rally.pY));

        rally.aiY += (rally.by - 44 - rally.aiY) * (1 - Math.pow(1 - Math.min(0.4, 0.065 * speedScale), step));
        rally.aiY = Math.max(40, Math.min(H - 96, rally.aiY));

        rally.bx += rally.vx * step; rally.by += rally.vy * step;
        if (rally.by < 44) { rally.by = 44; rally.vy = Math.abs(rally.vy); soundEngine.playTone(340, 0.04); }
        else if (rally.by > H - 12) { rally.by = H - 12; rally.vy = -Math.abs(rally.vy); soundEngine.playTone(340, 0.04); }
        if (rally.bx < 56 && rally.by > rally.pY && rally.by < rally.pY + 88 && rally.vx < 0) {
          rally.vx = Math.min(12, Math.abs(rally.vx) * 1.04); rally.vy += ((rally.by - (rally.pY + 44)) / 44) * 2;
          soundEngine.playTone(520, 0.06);
        }
        if (rally.bx > W - 56 && rally.by > rally.aiY && rally.by < rally.aiY + 88 && rally.vx > 0) {
          rally.vx = -Math.min(12, Math.abs(rally.vx) * 1.04);
          soundEngine.playTone(400, 0.06);
        }
        if (rally.bx < 0) { rally.aiScore++; rally.bx = W / 2; rally.by = H / 2; rally.vx = 5.5 * speedScale; rally.vy = 3.2 * speedScale; soundEngine.playHit(); }
        if (rally.bx > W) { rally.pScore++; score = rally.pScore * 120; rally.bx = W / 2; rally.by = H / 2; rally.vx = -5.5 * speedScale; rally.vy = 3.2 * speedScale; soundEngine.playScore(); onScoreRef.current(score, 1); }

        if (rally.pScore >= rally.winScore || rally.aiScore >= rally.winScore) {
          alive = false;
          if (rally.pScore > rally.aiScore) soundEngine.playWin(); else soundEngine.playLose();
          onGameOverRef.current(score, 1);
          return;
        }

        ctx.fillStyle = accent; ctx.fillRect(36, rally.pY, 14, 88);
        ctx.fillStyle = '#f4f4f5'; ctx.fillRect(W - 50, rally.aiY, 14, 88);
        ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(rally.bx, rally.by, 10, 0, Math.PI * 2); ctx.fill();

        drawHud(`MODE ${mode.toUpperCase()}   YOU ${rally.pScore} : ${rally.aiScore} CPU   FIRST TO ${rally.winScore}`);
      }
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      alive = false;
      if (endTimer) clearTimeout(endTimer);
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      canvas.removeEventListener('mousemove', handleMove);
      canvas.removeEventListener('mousedown', handleClick);
    };
  }, [game.id, restartKey]);

  return (
    <div className="relative w-full h-full flex flex-col items-center justify-center bg-[#090b0f] gap-3">
      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="w-full h-full max-h-[82%] object-contain rounded-lg cursor-pointer"
      />
      {game.engine === 'cricket_master' && (
        <div className="flex items-center gap-2 pb-2">
          {(['drive', 'loft', 'cut'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setShotType(s)}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                shotType === s ? 'bg-emerald-600 text-white' : 'bg-[#1a1f29] text-zinc-300 hover:bg-[#242b38]'
              }`}
            >
              {s}
            </button>
          ))}
          <button
            onClick={() => cricketSwingRef.current?.()}
            className="px-6 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition-colors"
          >
            Swing Bat (Space)
          </button>
        </div>
      )}
    </div>
  );
};
