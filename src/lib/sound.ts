class SoundEngine {
  private ctx: AudioContext | null = null;
  private volume = 0.45;
  private muted = false;

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
  }

  setMuted(m: boolean) {
    this.muted = m;
  }

  getVolume() {
    return this.volume;
  }

  isMuted() {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.volume <= 0.01) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  playTone(freq: number, duration = 0.09, type: OscillatorType = 'triangle', gainScale = 0.22) {
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(Math.max(0.001, this.volume * gainScale), ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Ignore
        }
      };
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      // Ignore audio errors in restricted tabs
    }
  }

  playScore() {
    this.playTone(540, 0.08, 'triangle', 0.2);
    setTimeout(() => this.playTone(760, 0.1, 'triangle', 0.18), 45);
  }

  playHit() {
    this.playTone(170, 0.1, 'sawtooth', 0.18);
  }

  playShoot() {
    this.playTone(620, 0.05, 'square', 0.08);
  }

  playWin() {
    [440, 554, 659, 880].forEach((f, i) => setTimeout(() => this.playTone(f, 0.14, 'triangle', 0.18), i * 70));
  }

  playLose() {
    [280, 220, 160].forEach((f, i) => setTimeout(() => this.playTone(f, 0.18, 'sawtooth', 0.16), i * 95));
  }

  playClick() {
    this.playTone(420, 0.04, 'sine', 0.12);
  }
}

export const soundEngine = new SoundEngine();
