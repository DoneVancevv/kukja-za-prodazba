/**
 * Мека позадинска музика генерирана со Web Audio API (без аудио датотеки).
 * Бавни топли акорди (Cmaj9 → Am9 → Fmaj7 → G6sus), филтер и едноставен ехо/реверб.
 * Стандардно ИСКЛУЧЕНА; AudioContext се создава дури на клик (правило на прелистувачите).
 */
const CHORDS = [
  [48, 55, 59, 62, 64], // Cmaj9
  [45, 52, 55, 59, 60], // Am9
  [41, 48, 52, 55, 57], // Fmaj7
  [43, 50, 55, 57, 62], // G6sus
];
const BAR = 6;           // секунди по акорд
const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class Music {
  constructor() { this.ctx = null; this.on = false; this.timer = null; this.step = 0; }

  _init() {
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    this.master = ctx.createGain(); this.master.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 0.4;
    // реверб: импулс од избледувачки шум
    const conv = ctx.createConvolver();
    const len = ctx.sampleRate * 3.5, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    conv.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.55;
    this.bus = ctx.createGain(); this.bus.gain.value = 1;
    this.bus.connect(lp); lp.connect(this.master); lp.connect(conv); conv.connect(wet); wet.connect(this.master);
    this.master.connect(ctx.destination);
  }

  _chord() {
    const ctx = this.ctx, t = ctx.currentTime, notes = CHORDS[this.step++ % CHORDS.length];
    notes.forEach((n, i) => {
      for (const det of [-4, 4]) {
        const o = ctx.createOscillator(); o.type = i === 0 ? 'sine' : 'triangle';
        o.frequency.value = hz(n + 12 * (i === 0 ? 0 : 0)); o.detune.value = det;
        const g = ctx.createGain(); const peak = (i === 0 ? 0.07 : 0.035);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(peak, t + 2.2);
        g.gain.linearRampToValueAtTime(peak * 0.7, t + BAR);
        g.gain.linearRampToValueAtTime(0, t + BAR + 2.5);
        o.connect(g); g.connect(this.bus); o.start(t); o.stop(t + BAR + 2.6);
      }
    });
    // ретка пентатонска нота горе
    if (Math.random() < 0.7) {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.value = hz([72, 74, 76, 79, 81][Math.floor(Math.random() * 5)]);
      const g = ctx.createGain(); const s = t + 1 + Math.random() * 3;
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(0.03, s + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, s + 3);
      o.connect(g); g.connect(this.bus); o.start(s); o.stop(s + 3.1);
    }
  }

  async toggle(force) {
    const want = force ?? !this.on;
    if (want === this.on) return this.on;
    if (!this.ctx) this._init();
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    if (want) {
      this.master.gain.linearRampToValueAtTime(0.9, t + 2);
      this._chord(); this.timer = setInterval(() => this._chord(), BAR * 1000);
    } else {
      this.master.gain.linearRampToValueAtTime(0, t + 1.2);
      clearInterval(this.timer); this.timer = null;
    }
    this.on = want;
    return this.on;
  }

  dispose() { clearInterval(this.timer); if (this.ctx) this.ctx.close(); this.ctx = null; this.on = false; }
}
