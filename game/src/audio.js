// Tiny WebAudio synthesiser: engine drone, boost hiss and short cues for
// pickups, items, hits, laps, countdown and the finish fanfare. No audio files.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.engine = null;
    this.noiseBuffer = null;
    this.started = false;
  }

  /** Must be called from a user gesture (click / keydown). */
  start() {
    if (this.started) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this._makeNoise();
      this.started = true;
    } catch (err) {
      this.ctx = null;
    }
  }

  _makeNoise() {
    const len = this.ctx.sampleRate * 0.6;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }

  ensureEngine() {
    if (!this.ctx || this.engine) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 70;
    const osc2 = this.ctx.createOscillator();
    osc2.type = 'square';
    osc2.frequency.value = 35;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0;
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start();
    osc2.start();
    this.engine = { osc, osc2, filter, gain };
  }

  /** Update engine drone from speed (0..1+) and boost state. */
  setEngine(speedFactor, boosting, active) {
    if (!this.ctx) return;
    this.ensureEngine();
    if (!this.engine) return;
    const targetGain = active ? 0.055 : 0.0;
    const freq = 58 + speedFactor * 150 + (boosting ? 46 : 0);
    const t = this.ctx.currentTime;
    this.engine.gain.gain.setTargetAtTime(targetGain, t, 0.08);
    this.engine.osc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engine.osc2.frequency.setTargetAtTime(freq * 0.5, t, 0.06);
    this.engine.filter.frequency.setTargetAtTime(420 + speedFactor * 900 + (boosting ? 600 : 0), t, 0.08);
  }

  tone(freq, duration, type = 'sine', volume = 0.18, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.03);
  }

  noise(duration, volume = 0.16, filterHz = 1200, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterHz;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  playClick() { this.tone(660, 0.06, 'triangle', 0.12); }
  playPickup() { this.tone(880, 0.09, 'triangle', 0.16); this.tone(1320, 0.12, 'triangle', 0.14, null, 0.07); }
  playDriftTier(tier) { this.tone(520 + tier * 160, 0.1, 'square', 0.07); }
  playBoost(tier = 1) { this.noise(0.35, 0.16, 900 + tier * 400); this.tone(220, 0.3, 'sawtooth', 0.09, 520); }
  playGate(chain) { this.tone(440 + chain * 90, 0.16, 'triangle', 0.14, 880 + chain * 120); this.noise(0.25, 0.1, 2400); }
  playUse(kind) {
    if (kind === 'nitro') this.playBoost(2);
    else if (kind === 'missile') { this.noise(0.2, 0.14, 1800); this.tone(700, 0.25, 'sawtooth', 0.1, 200); }
    else if (kind === 'shield') { this.tone(520, 0.3, 'sine', 0.12, 1040); }
    else if (kind === 'mine') { this.tone(180, 0.16, 'square', 0.12, 90); }
  }
  playHit() { this.noise(0.3, 0.24, 420); this.tone(140, 0.3, 'sawtooth', 0.18, 60); }
  playBlocked() { this.tone(980, 0.16, 'sine', 0.14, 620); }
  playLap() { this.tone(740, 0.12, 'triangle', 0.15); this.tone(1110, 0.18, 'triangle', 0.14, null, 0.1); }
  playCountdown(go) {
    if (go) { this.tone(1046, 0.4, 'triangle', 0.2); this.tone(1568, 0.45, 'triangle', 0.12, null, 0.02); }
    else this.tone(523, 0.16, 'triangle', 0.17);
  }
  playFinish() {
    const notes = [523, 659, 784, 1046, 1318];
    notes.forEach((n, i) => this.tone(n, 0.28, 'triangle', 0.16, null, i * 0.11));
  }
  playBump() { this.noise(0.09, 0.08, 260); }
}
