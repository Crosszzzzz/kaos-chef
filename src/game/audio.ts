import { SoundEvent } from '../shared/types';

class GameAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private lastPlayed: Record<string, number> = {};

  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
  }

  isMuted(): boolean {
    return this.muted;
  }

  play(kind: SoundEvent['kind']) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const nowMs = performance.now();
    const minGap = kind === 'chop' ? 140 : kind === 'sizzle' ? 900 : 70;
    if (this.lastPlayed[kind] && nowMs - this.lastPlayed[kind] < minGap) return;
    this.lastPlayed[kind] = nowMs;

    const ctx = this.ctx;
    const t = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    switch (kind) {
      case 'pickup': {
        this.tone(t, 360 * jitter, 580 * jitter, 0.08, 'triangle', 0.12);
        break;
      }
      case 'drop': {
        this.tone(t, 280 * jitter, 150 * jitter, 0.07, 'sine', 0.1);
        break;
      }
      case 'chop': {
        this.noiseBurst(t, 0.04, 1800, 0.09);
        this.tone(t, 190 * jitter, 110 * jitter, 0.05, 'square', 0.04);
        break;
      }
      case 'sizzle': {
        this.noiseBurst(t, 0.18, 3200, 0.045);
        break;
      }
      case 'wash': {
        this.noiseBurst(t, 0.12, 2400, 0.05);
        this.tone(t, 520 * jitter, 760 * jitter, 0.08, 'sine', 0.04);
        break;
      }
      case 'serve': {
        this.tone(t, 523.25, 523.25, 0.1, 'triangle', 0.15);
        this.tone(t + 0.08, 659.25, 659.25, 0.12, 'triangle', 0.15);
        this.tone(t + 0.17, 783.99, 1046.5, 0.24, 'triangle', 0.18);
        break;
      }
      case 'burn': {
        this.tone(t, 220, 140, 0.28, 'sawtooth', 0.1);
        this.tone(t + 0.14, 190, 120, 0.25, 'sawtooth', 0.09);
        break;
      }
      case 'dash': {
        this.noiseBurst(t, 0.1, 900, 0.08);
        this.tone(t, 260, 520, 0.09, 'sine', 0.06);
        break;
      }
      case 'stun': {
        this.tone(t, 640, 180, 0.22, 'sawtooth', 0.14);
        this.tone(t + 0.1, 880, 420, 0.18, 'triangle', 0.12);
        this.tone(t + 0.22, 660, 320, 0.2, 'sine', 0.1);
        break;
      }
      case 'curse': {
        this.tone(t, 440, 622, 0.15, 'square', 0.08);
        this.tone(t + 0.14, 311, 220, 0.28, 'sawtooth', 0.09);
        break;
      }
      case 'ping': {
        this.tone(t, 740, 990, 0.1, 'sine', 0.12);
        break;
      }
      case 'boss_slam': {
        this.tone(t, 120, 42, 0.42, 'triangle', 0.26);
        this.noiseBurst(t, 0.28, 340, 0.18);
        break;
      }
      case 'order_fail': {
        this.tone(t, 330, 260, 0.16, 'sawtooth', 0.09);
        this.tone(t + 0.16, 260, 180, 0.22, 'sawtooth', 0.1);
        break;
      }
      case 'level_clear': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, i) => this.tone(t + i * 0.1, n, n, 0.26, 'triangle', 0.15));
        break;
      }
      case 'fall': {
        this.tone(t, 520, 95, 0.42, 'sawtooth', 0.14);
        this.noiseBurst(t + 0.22, 0.26, 520, 0.14);
        break;
      }
      case 'trash': {
        this.tone(t, 200, 90, 0.12, 'triangle', 0.1);
        break;
      }
    }
  }

  private tone(
    start: number,
    f1: number,
    f2: number,
    dur: number,
    type: OscillatorType,
    vol: number
  ) {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, f2), start + dur);
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  private noiseBurst(start: number, dur: number, freq: number, vol: number) {
    if (!this.ctx) return;
    const size = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, size, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < size; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, start);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(start);
  }
}

export const gameAudio = new GameAudio();
