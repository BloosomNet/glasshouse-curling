// Tiny WebAudio synthesizer for Glasshouse Curling.
// Produces stone slide rumble, granite clack on collision, board thud,
// crisp broom swish while sweeping, and warm scoring chimes — zero external files.

export class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
    this.slideNode = null;
    this.slideGain = null;
    this.slideFilter = null;
    this.sweepNode = null;
    this.sweepGain = null;
    this.sweepFilter = null;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.noiseBuffer = this.createNoiseBuffer(2.0);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.muted) {
      this.stopLoops();
    }
  }

  createNoiseBuffer(seconds) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  ensureLoops() {
    if (!this.ctx || !this.noiseBuffer) return false;
    if (!this.slideNode) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 180;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.ctx.destination);
      src.start();
      this.slideNode = src;
      this.slideFilter = filter;
      this.slideGain = gain;
    }
    if (!this.sweepNode) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1750;
      filter.Q.value = 1.6;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.ctx.destination);
      src.start();
      this.sweepNode = src;
      this.sweepFilter = filter;
      this.sweepGain = gain;
    }
    return true;
  }

  updateLoops(stoneSpeed, sweepStrength, time) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') {
      this.stopLoops();
      return;
    }
    if (!this.ensureLoops()) return;

    const now = this.ctx.currentTime;
    const speedNorm = Math.min(1, stoneSpeed / 560);
    this.slideGain.gain.setTargetAtTime(speedNorm * 0.095, now, 0.05);
    this.slideFilter.frequency.setTargetAtTime(110 + speedNorm * 240, now, 0.05);

    const sw = stoneSpeed > 18 ? sweepStrength : 0;
    const pulse = 0.6 + 0.4 * Math.abs(Math.sin(time * 22));
    this.sweepGain.gain.setTargetAtTime(sw * pulse * 0.09, now, 0.03);
    this.sweepFilter.frequency.setTargetAtTime(1400 + pulse * 950, now, 0.03);
  }

  stopLoops() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.slideGain) this.slideGain.gain.setTargetAtTime(0, now, 0.04);
    if (this.sweepGain) this.sweepGain.gain.setTargetAtTime(0, now, 0.04);
  }

  playThrow() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(64, now + 0.14);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playClack(speed = 200) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const strength = Math.min(1, Math.max(0.18, speed / 420));

    // Crisp granite resonance ping
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980 + strength * 420, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.08);
    gain.gain.setValueAtTime(0.20 * strength, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);

    // Short percussive click transient
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2400;
      bp.Q.value = 2.5;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.22 * strength, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      src.connect(bp).connect(ng).connect(this.ctx.destination);
      src.start(now);
      src.stop(now + 0.04);
    }
  }

  playBoardThud(speed = 80) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const strength = Math.min(1, Math.max(0.15, speed / 180));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.1);
    gain.gain.setValueAtTime(0.16 * strength, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  playScoreChime(isPlayerScore = true) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const notes = isPlayerScore ? [523.25, 659.25, 783.99, 1046.5] : [440, 392, 349.23];
    notes.forEach((freq, i) => {
      const t = now + i * 0.095;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  playOutNote() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(165, now + 0.22);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
  }
}
