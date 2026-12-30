/**
 * Glasshouse Curling — Procedural WebAudio synthesizer (zero audio files).
 * Provides sliding stone rumble, granite collision clacks, board thuds,
 * brush swishes, release whoosh, hog/back fault tones, and score chimes.
 */

export class CurlingAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;

    // Continuous sliding stone rumble graph
    this.rumbleSource = null;
    this.rumbleFilter = null;
    this.rumbleGain = null;

    // Rate-limit brush swishes so scrubbing sounds rhythmic, not noisy
    this.lastSwishTime = 0;
  }

  unlock() {
    if (this.muted) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this._buildNoiseBuffer();
      this._startRumbleLoop();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.muted && this.rumbleGain && this.ctx) {
      this.rumbleGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _buildNoiseBuffer() {
    if (!this.ctx) return;
    const length = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pinkish granite noise character
      data[i] = (last + 0.06 * white) / 1.06;
      last = data[i];
    }
    this.noiseBuffer = buffer;
  }

  _startRumbleLoop() {
    if (!this.ctx || !this.noiseBuffer || this.rumbleSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 140;
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();

    this.rumbleSource = src;
    this.rumbleFilter = filter;
    this.rumbleGain = gain;
  }

  /**
   * Update continuous sliding granite-on-pebble rumble proportional to top stone speed.
   */
  updateRumble(speed) {
    if (!this.ctx || !this.rumbleGain || !this.rumbleFilter) return;
    const now = this.ctx.currentTime;
    if (this.muted || speed < 10) {
      this.rumbleGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }
    const norm = Math.min(1, speed / 720);
    this.rumbleFilter.frequency.setTargetAtTime(105 + norm * 160, now, 0.06);
    this.rumbleGain.gain.setTargetAtTime(0.05 + norm * 0.12, now, 0.06);
  }

  playRelease() {
    if (this.muted) return;
    const ctx = this.unlock();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(86, now + 0.14);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  /**
   * Crisp granite-on-granite clack scaled by impact speed.
   */
  playCollision(impactSpeed = 200) {
    if (this.muted) return;
    const ctx = this.unlock();
    if (!ctx) return;
    const now = ctx.currentTime;
    const strength = Math.max(0.18, Math.min(1, impactSpeed / 580));

    // High resonant granite ring transient
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980 + strength * 420, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.07);
    oscGain.gain.setValueAtTime(0.22 * strength, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);

    // Secondary crisp overtone snap
    if (this.noiseBuffer) {
      const snap = ctx.createBufferSource();
      snap.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2100 + strength * 900;
      bp.Q.value = 2.4;
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.28 * strength, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      snap.connect(bp);
      bp.connect(sGain);
      sGain.connect(ctx.destination);
      snap.start(now);
      snap.stop(now + 0.06);
    }
  }

  playBoardHit(impactSpeed = 120) {
    if (this.muted) return;
    const ctx = this.unlock();
    if (!ctx) return;
    const now = ctx.currentTime;
    const strength = Math.max(0.15, Math.min(0.85, impactSpeed / 400));

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.11);
    gain.gain.setValueAtTime(0.18 * strength, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playBrushSwish(intensity = 0.7) {
    if (this.muted || !this.noiseBuffer) return;
    const ctx = this.unlock();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastSwishTime < 0.11) return;
    this.lastSwishTime = now;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1100 + intensity * 700, now);
    filter.frequency.exponentialRampToValueAtTime(1950 + intensity * 600, now + 0.08);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    const peak = 0.075 + intensity * 0.075;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now, Math.random() * 1.2, 0.12);
  }

  playScoreChime(points = 1) {
    if (this.muted) return;
    const ctx = this.unlock();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = points > 0 ? [523.25, 659.25, 783.99, 1046.5] : [392.0, 349.23];
    const count = points > 0 ? Math.min(notes.length, 2 + points) : 2;

    for (let i = 0; i < count; i++) {
      const start = now + i * 0.095;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i], start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    }
  }

  playFault() {
    if (this.muted) return;
    const ctx = this.unlock();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.13;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(i === 0 ? 270 : 210, t);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    }
  }
}
