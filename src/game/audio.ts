import { GamePhase, SoundEvent } from '../shared/types';

/**
 * Procedural audio engine: soft, friendly one-shot SFX + a looping ambient
 * "pressure" soundtrack synthesized with WebAudio (no asset files needed).
 * Everything is created lazily on the first user gesture via unlock().
 */

const STEP_DURATION = 0.34; // seconds per music step (8 steps per bar, 4 bars loop)
const STEPS_PER_LOOP = 32;

// 4-bar progression in A minor with a tense dominant at the end (Am - Fmaj7 - Dm - E).
const CHORD_PROGRESSION: number[][] = [
  [110.0, 164.81, 220.0, 261.63], // Am
  [87.31, 130.81, 174.61, 220.0], // Fmaj7
  [73.42, 110.0, 146.83, 174.61], // Dm
  [82.41, 123.47, 164.81, 207.65], // E (tension)
];

// Gentle plucked arpeggio: which chord tone (octave up) plays on each step of the bar.
const ARP_PATTERN: Array<number | null> = [null, 2, null, 1, 3, null, 2, null];

class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;

  private muted = false;
  private phase: GamePhase = 'title';
  private pressure = 0;

  private lastPlayed: Record<string, number> = {};

  private musicTimer: number | null = null;
  private stepCursor = 0;
  private nextStepTime = 0;

  unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.ensureGraph();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.ctx) {
      this.startMusic();
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(m ? 0 : 1, now, 0.05);
    }
    if (m && this.ctx) {
      // Park the music scheduler while silenced so it resumes cleanly when unmuted.
      this.nextStepTime = this.ctx.currentTime + 0.08;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  /** Adjusts music presence for the current game phase (title, playing, paused...). */
  setPhase(phase: GamePhase) {
    if (this.phase === phase) return;
    this.phase = phase;
    this.applyMusicMix();
  }

  /** 0..1 tension level; swells the music filter, arp and pulse as the timer runs down. */
  setPressure(value: number) {
    const p = Math.max(0, Math.min(1, value));
    if (Math.abs(p - this.pressure) < 0.01) return;
    this.pressure = p;
    this.applyMusicMix();
  }

  private ensureGraph() {
    if (!this.ctx || this.masterGain) return;
    const ctx = this.ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 1;
    master.connect(ctx.destination);
    this.masterGain = master;

    const musicFilter = ctx.createBiquadFilter();
    musicFilter.type = 'lowpass';
    musicFilter.frequency.value = 1100;
    musicFilter.Q.value = 0.7;

    const musicGain = ctx.createGain();
    musicGain.gain.value = 0;
    musicFilter.connect(musicGain);
    musicGain.connect(master);
    this.musicFilter = musicFilter;
    this.musicGain = musicGain;

    const sfx = ctx.createGain();
    sfx.gain.value = 0.9;
    sfx.connect(master);
    this.sfxGain = sfx;

    this.applyMusicMix(true);
  }

  private applyMusicMix(immediate = false) {
    if (!this.ctx || !this.musicGain || !this.musicFilter) return;
    const now = this.ctx.currentTime;
    const base =
      this.phase === 'playing'
        ? 0.46 + this.pressure * 0.34
        : this.phase === 'title'
          ? 0.34
          : this.phase === 'paused'
            ? 0.12
            : 0.2;
    const cutoff = 950 + this.pressure * 2900;
    if (immediate) {
      this.musicGain.gain.setValueAtTime(base, now);
      this.musicFilter.frequency.setValueAtTime(cutoff, now);
    } else {
      this.musicGain.gain.setTargetAtTime(base, now, 0.7);
      this.musicFilter.frequency.setTargetAtTime(cutoff, now, 0.5);
    }
  }

  private startMusic() {
    if (typeof window === 'undefined' || this.musicTimer !== null || !this.ctx) return;
    this.nextStepTime = this.ctx.currentTime + 0.1;
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 110);
    this.scheduleMusic();
  }

  private scheduleMusic() {
    const ctx = this.ctx;
    if (!ctx || !this.musicFilter || !this.musicGain) return;
    if (ctx.state !== 'running' || this.muted) {
      this.nextStepTime = ctx.currentTime + 0.08;
      return;
    }
    const now = ctx.currentTime;
    if (this.nextStepTime < now - 0.25) {
      this.nextStepTime = now + 0.04;
    }
    const horizon = now + 0.45;
    let guard = 0;
    while (this.nextStepTime < horizon && guard < 8) {
      this.scheduleStep(this.stepCursor, this.nextStepTime);
      this.stepCursor = (this.stepCursor + 1) % STEPS_PER_LOOP;
      this.nextStepTime += STEP_DURATION;
      guard += 1;
    }
  }

  private scheduleStep(step: number, time: number) {
    const bar = Math.floor(step / 8) % 4;
    const inBar = step % 8;
    const chord = CHORD_PROGRESSION[bar];
    const pressure = this.pressure;
    const barDuration = 8 * STEP_DURATION;

    if (inBar === 0) {
      // Warm pad swell across the bar (paired detuned sines for a soft chorus).
      chord.forEach((freq, i) => {
        const vol = i === 0 ? 0.05 : 0.028;
        const detune = i % 2 === 0 ? -5 : 5;
        this.musicTone(time, freq, barDuration * 0.98, 'sine', vol, 0.7, 0.9, detune);
        this.musicTone(time, freq, barDuration * 0.98, 'triangle', vol * 0.35, 0.9, 0.9, -detune);
      });
    }

    // Soft arpeggio plucks from the upper chord tones.
    const arpTone = ARP_PATTERN[inBar];
    if (arpTone !== null) {
      const freq = chord[arpTone] * 2;
      const vol = 0.026 + pressure * 0.014;
      this.musicTone(time, freq, 0.75, 'triangle', vol, 0.02, 0.55, 0);
    }

    // Pulsing low "pressure" heartbeat that grows as the level timer runs down.
    if (pressure > 0.22 && inBar % 2 === 0) {
      const pulseVol = 0.02 + pressure * 0.05;
      this.musicTone(time, chord[0], 0.24, 'triangle', pulseVol, 0.012, 0.16, 0);
    }

    // High shimmer on the off-beats when things get really tense.
    if (pressure > 0.55 && (inBar === 3 || inBar === 7)) {
      this.musicTone(time, chord[3] * 4, 0.5, 'sine', 0.012 + pressure * 0.01, 0.03, 0.4, 0);
    }
  }

  private musicTone(
    start: number,
    freq: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    attack: number,
    release: number,
    detune: number
  ) {
    if (!this.ctx || !this.musicFilter) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (detune !== 0) osc.detune.setValueAtTime(detune, start);

    const safeDur = Math.max(dur, attack + release + 0.05);
    const sustainEnd = Math.max(start + attack, start + safeDur - release);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(vol, start + attack);
    gain.gain.setValueAtTime(vol, sustainEnd);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + safeDur);

    osc.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(start);
    osc.stop(start + safeDur + 0.05);
  }

  play(kind: SoundEvent['kind']) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.sfxGain) return;
    const nowMs = performance.now();
    const minGap = kind === 'chop' ? 160 : kind === 'sizzle' ? 950 : 75;
    if (this.lastPlayed[kind] && nowMs - this.lastPlayed[kind] < minGap) return;
    this.lastPlayed[kind] = nowMs;

    const t = this.ctx.currentTime + 0.005;
    const jitter = 0.96 + Math.random() * 0.08;

    switch (kind) {
      case 'pickup': {
        // Soft upward "boop".
        this.tone(t, 420 * jitter, 640 * jitter, 0.1, 'sine', 0.085);
        this.tone(t + 0.02, 640 * jitter, 840 * jitter, 0.09, 'sine', 0.03);
        break;
      }
      case 'drop': {
        // Gentle downward plop.
        this.tone(t, 330 * jitter, 210 * jitter, 0.1, 'sine', 0.075);
        break;
      }
      case 'chop': {
        // Soft wooden tap instead of a harsh click.
        this.noiseBurst(t, 0.035, 1300, 0.045, 'lowpass');
        this.tone(t, 230 * jitter, 165 * jitter, 0.055, 'sine', 0.035);
        break;
      }
      case 'sizzle': {
        // Warm, airy pan sizzle.
        this.noiseBurst(t, 0.24, 2100, 0.02, 'bandpass');
        break;
      }
      case 'wash': {
        // Watery bubbles.
        this.noiseBurst(t, 0.14, 1900, 0.025, 'bandpass');
        this.tone(t, 540 * jitter, 760 * jitter, 0.1, 'sine', 0.038);
        break;
      }
      case 'serve': {
        // Bright, friendly chime arpeggio.
        this.tone(t, 523.25, 523.25, 0.14, 'sine', 0.085);
        this.tone(t + 0.075, 659.25, 659.25, 0.16, 'sine', 0.085);
        this.tone(t + 0.16, 783.99, 783.99, 0.2, 'triangle', 0.075);
        this.tone(t + 0.25, 1046.5, 1046.5, 0.34, 'sine', 0.07);
        break;
      }
      case 'burn': {
        // Soft two-note "uh-oh" instead of a growl.
        this.tone(t, 330, 294, 0.16, 'triangle', 0.075);
        this.tone(t + 0.15, 262, 220, 0.24, 'triangle', 0.07);
        break;
      }
      case 'dash': {
        // Light airy whoosh.
        this.noiseBurst(t, 0.11, 620, 0.05, 'lowpass');
        this.tone(t, 300, 560, 0.1, 'sine', 0.04);
        break;
      }
      case 'stun': {
        // Soft cartoon "boing".
        this.tone(t, 420, 260, 0.16, 'sine', 0.075);
        this.tone(t + 0.1, 520, 180, 0.28, 'triangle', 0.065);
        break;
      }
      case 'curse': {
        // Mysterious minor two-note sting.
        this.tone(t, 440, 440, 0.2, 'sine', 0.06);
        this.tone(t + 0.14, 329.63, 293.66, 0.36, 'triangle', 0.055);
        break;
      }
      case 'ping': {
        // Friendly bell ping.
        this.tone(t, 880, 880, 0.12, 'sine', 0.075);
        this.tone(t, 1320, 1320, 0.16, 'sine', 0.03);
        break;
      }
      case 'boss_slam': {
        // Deep soft thud + low rumble.
        this.tone(t, 105, 46, 0.5, 'sine', 0.2);
        this.noiseBurst(t, 0.32, 220, 0.07, 'lowpass');
        break;
      }
      case 'order_fail': {
        // Gentle descending sigh.
        this.tone(t, 392, 392, 0.18, 'sine', 0.065);
        this.tone(t + 0.15, 329.63, 293.66, 0.3, 'triangle', 0.065);
        break;
      }
      case 'level_clear': {
        // Warm celebratory chime.
        const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        notes.forEach((n, i) => this.tone(t + i * 0.095, n, n, 0.32, 'sine', 0.08));
        break;
      }
      case 'fall': {
        // Soft tumbling slide.
        this.tone(t, 460, 130, 0.38, 'sine', 0.075);
        this.noiseBurst(t + 0.18, 0.22, 420, 0.03, 'lowpass');
        break;
      }
      case 'trash': {
        // Muted soft thunk.
        this.tone(t, 190, 115, 0.12, 'sine', 0.06);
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
    if (!this.ctx || !this.sfxGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f1, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, f2), start + dur);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(start);
    osc.stop(start + dur + 0.03);
  }

  private noiseBurst(
    start: number,
    dur: number,
    freq: number,
    vol: number,
    filterType: BiquadFilterType = 'bandpass'
  ) {
    if (!this.ctx || !this.sfxGain) return;
    const size = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, size, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < size; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, start);
    if (filterType === 'bandpass') filter.Q.value = 0.9;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(start);
  }
}

export const gameAudio = new GameAudio();
