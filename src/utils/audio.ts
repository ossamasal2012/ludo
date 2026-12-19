class SoundEngine {
  private ctx: AudioContext | null = null;
  enabled = true;
  volume = 0.7;

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(freq: number, endFreq: number, duration: number, type: OscillatorType = 'triangle', gainScale = 0.16, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    const peak = Math.max(0.001, gainScale * this.volume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playDiceRoll() {
    for (let i = 0; i < 4; i++) {
      this.tone(240 + Math.random() * 180, 140, 0.045, 'square', 0.06, i * 0.055);
    }
    this.tone(420, 260, 0.09, 'triangle', 0.1, 0.24);
  }

  playStep() {
    this.tone(360, 520, 0.08, 'sine', 0.12);
  }

  playCapture() {
    this.tone(540, 160, 0.18, 'sawtooth', 0.12);
    this.tone(220, 440, 0.14, 'triangle', 0.12, 0.09);
  }

  playHome() {
    this.tone(523.25, 523.25, 0.12, 'triangle', 0.14, 0);
    this.tone(659.25, 659.25, 0.14, 'triangle', 0.14, 0.09);
    this.tone(783.99, 783.99, 0.22, 'triangle', 0.15, 0.18);
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, n, idx === 3 ? 0.45 : 0.16, 'triangle', 0.16, idx * 0.12);
    });
  }

  playNotification() {
    this.tone(680, 880, 0.1, 'sine', 0.09);
  }
}

export const soundEngine = new SoundEngine();
