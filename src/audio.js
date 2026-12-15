// 程序化合成音效（无外部素材）。爆炸声带距离衰减、低通和声速延迟，
// 为后续「声音传播系统」预留接口：playAt(位置) 统一计算距离与遮挡。
import { CFG } from './config.js';

export class AudioSys {
  constructor() { this.ctx = null; this.listenerPos = { x: 0, y: 0, z: 0 }; }

  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -12;
    this.comp.ratio.value = 6;
    this.master = ctx.createGain();
    this.master.gain.value = CFG.audio.masterVolume;
    this.master.connect(this.comp).connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  get ok() { return this.ctx && this.ctx.state === 'running'; }

  setListener(pos, fwd) {
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)
      || !Number.isFinite(fwd.x) || !Number.isFinite(fwd.y) || !Number.isFinite(fwd.z)) return;
    this.listenerPos = { x: pos.x, y: pos.y, z: pos.z };
    if (!this.ctx) return;
    this.master.gain.value = Math.max(0, Number.isFinite(CFG.audio.masterVolume) ? CFG.audio.masterVolume : 0.7);
    const L = this.ctx.listener;
    if (L.positionX) {
      const t = this.ctx.currentTime;
      L.positionX.setValueAtTime(pos.x, t); L.positionY.setValueAtTime(pos.y, t); L.positionZ.setValueAtTime(pos.z, t);
      L.forwardX.setValueAtTime(fwd.x, t); L.forwardY.setValueAtTime(fwd.y, t); L.forwardZ.setValueAtTime(fwd.z, t);
      L.upX.setValueAtTime(0, t); L.upY.setValueAtTime(1, t); L.upZ.setValueAtTime(0, t);
    } else {
      L.setPosition(pos.x, pos.y, pos.z);
      L.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0);
    }
  }

  _releaseBus(bus) {
    if (!bus || bus.disposed) return;
    bus.refs--;
    if (bus.refs <= 0) {
      bus.disposed = true;
      for (const n of bus.nodes) { try { n.disconnect(); } catch { /* 忽略 */ } }
    }
  }

  _noise(t, dur, out, { type = 'lowpass', f0 = 1000, f1 = null, q = 0.7, gain = 1, attack = 0.002 } = {}) {
    if (!Number.isFinite(t) || !Number.isFinite(dur)) return;
    const ctx = this.ctx;
    const t0 = Math.max(ctx.currentTime, t);
    const atk = Math.max(0.001, Number.isFinite(attack) ? attack : 0.002);
    const d = Math.max(atk + 0.005, dur);
    const gPeak = Math.max(0.0002, Number.isFinite(gain) ? gain : 0.0002);
    const freq0 = Math.max(20, Math.min(20000, Number.isFinite(f0) ? f0 : 1000));
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = ctx.createBiquadFilter();
    f.type = type; f.Q.value = Math.max(0.001, Number.isFinite(q) ? q : 0.7);
    f.frequency.setValueAtTime(freq0, t0);
    if (f1 != null && Number.isFinite(f1)) f.frequency.exponentialRampToValueAtTime(Math.max(20, Math.min(20000, f1)), t0 + d);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gPeak, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    src.connect(f).connect(g).connect(out);
    const bus = out._bus;
    if (bus) bus.refs++;
    src.onended = () => {
      try { src.disconnect(); f.disconnect(); g.disconnect(); } catch { /* 忽略 */ }
      this._releaseBus(bus);
    };
    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + d + 0.05);
  }

  _tone(t, dur, out, { type = 'sine', f0 = 100, f1 = null, gain = 0.5, attack = 0.003 } = {}) {
    if (!Number.isFinite(t) || !Number.isFinite(dur)) return;
    const ctx = this.ctx;
    const t0 = Math.max(ctx.currentTime, t);
    const atk = Math.max(0.001, Number.isFinite(attack) ? attack : 0.003);
    const d = Math.max(atk + 0.005, dur);
    const gPeak = Math.max(0.0002, Number.isFinite(gain) ? gain : 0.0002);
    const freq0 = Math.max(20, Math.min(20000, Number.isFinite(f0) ? f0 : 100));
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq0, t0);
    if (f1 != null && Number.isFinite(f1)) o.frequency.exponentialRampToValueAtTime(Math.max(20, Math.min(20000, f1)), t0 + d);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gPeak, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g).connect(out);
    const bus = out._bus;
    if (bus) bus.refs++;
    o.onended = () => {
      try { o.disconnect(); g.disconnect(); } catch { /* 忽略 */ }
      this._releaseBus(bus);
    };
    o.start(t0);
    o.stop(t0 + d + 0.05);
  }

  // 在世界坐标处发声：返回 { out, t }，out 已接好距离衰减/低通/声像，播放完毕自动断开避免节点泄漏
  _at(pos, baseGain = 1) {
    const ctx = this.ctx;
    const L = this.listenerPos;
    const px = Number.isFinite(pos?.x) ? pos.x : L.x;
    const py = Number.isFinite(pos?.y) ? pos.y : L.y;
    const pz = Number.isFinite(pos?.z) ? pos.z : L.z;
    const d = Math.hypot(px - L.x, py - L.y, pz - L.z);
    const speed = Math.max(10, Number.isFinite(CFG.audio.speedOfSound) ? CFG.audio.speedOfSound : 343);
    const t = ctx.currentTime + Math.min(2, d / speed);
    const pan = ctx.createPanner();
    pan.panningModel = 'equalpower';
    pan.rolloffFactor = 0;
    if (pan.positionX) { pan.positionX.value = px; pan.positionY.value = py; pan.positionZ.value = pz; }
    else pan.setPosition(px, py, pz);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.max(300, 16000 / (1 + d * 0.12));
    const g = ctx.createGain();
    g.gain.value = Math.max(0, baseGain) / (1 + d * 0.09);
    lp.connect(g).connect(pan).connect(this.master);
    lp._bus = { refs: 0, disposed: false, nodes: [lp, g, pan] };
    return { out: lp, t, d };
  }

  // 每把枪独立的枪声；消音器把高频爆裂换成闷响，并大幅降低音量
  shot(kind = 'hc30', suppressed = false, loud = 1) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, m = this.master;
    const p = 0.94 + Math.random() * 0.12;
    if (kind === 'hc30' && !suppressed) {
      this._tone(t, 0.2, m, { f0: 150 * p, f1: 40, gain: 0.9 });
      this._noise(t, 0.09, m, { type: 'bandpass', f0: 1900 * p, q: 0.8, gain: 0.8 });
      this._noise(t, 0.32, m, { type: 'lowpass', f0: 900, f1: 120, gain: 0.7 });
      this._tone(t + 0.035, 0.03, m, { type: 'square', f0: 2300 * p, gain: 0.04 });
      return;
    }
    const P = {
      ak: { crack: 1300, thump: 105, body: 0.26, g: 0.8 },
      ar: { crack: 2300, thump: 135, body: 0.2, g: 0.72 },
      smg: { crack: 1700, thump: 160, body: 0.14, g: 0.6 },
      pistol: { crack: 2000, thump: 150, body: 0.16, g: 0.62 },
      hc30: { crack: 1900, thump: 150, body: 0.3, g: 0.9 },
    }[kind] || { crack: 1800, thump: 130, body: 0.2, g: 0.7 };
    const G = P.g * Math.max(0.15, loud);
    if (suppressed) {
      this._noise(t, 0.06, m, { type: 'lowpass', f0: 900 * p, gain: 0.55 * G });
      this._tone(t, 0.07, m, { f0: P.thump * 0.9 * p, f1: 50, gain: 0.35 * G });
      this._tone(t + 0.018, 0.025, m, { type: 'square', f0: 1900 * p, gain: 0.05 }); // 机械声（消音后更明显）
      this._noise(t + 0.015, 0.03, m, { type: 'bandpass', f0: 3200, q: 3, gain: 0.12 });
      return;
    }
    this._noise(t, 0.06, m, { type: 'bandpass', f0: P.crack * p, q: 0.9, gain: 0.85 * G });
    this._tone(t, 0.14, m, { f0: P.thump * p, f1: 42, gain: 0.7 * G });
    this._noise(t, P.body, m, { type: 'lowpass', f0: 1400, f1: 180, gain: 0.5 * G });
    this._tone(t + 0.025, 0.02, m, { type: 'square', f0: 2600 * p, gain: 0.03 });
  }

  weaponSwitch() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this._noise(t, 0.12, this.master, { type: 'bandpass', f0: 900, q: 1.2, gain: 0.25 });
    this._tone(t + 0.1, 0.04, this.master, { type: 'square', f0: 1200, gain: 0.05 });
  }
  modeSwitch() { if (this.ok) this._tone(this.ctx.currentTime, 0.03, this.master, { type: 'square', f0: 2200, gain: 0.06 }); }

  // 命中人形靶：沉闷的布料/填充物声；命中插板：金属声（被挡住时更清脆）
  bodyHit(pos, armor, blocked) {
    if (!this.ok) return;
    const { out, t } = this._at(pos, 0.8);
    if (armor) {
      this._tone(t, blocked ? 0.35 : 0.18, out, { type: 'triangle', f0: blocked ? 1650 : 1100, gain: blocked ? 0.2 : 0.12 });
      this._noise(t, 0.05, out, { type: 'highpass', f0: 3000, gain: 0.25 });
    }
    if (!blocked) this._noise(t, 0.08, out, { type: 'lowpass', f0: 500, gain: 0.45 });
  }
  // 玩家侧提示音（不受距离影响）
  confirm(kind) {
    if (!this.ok) return;
    const t = this.ctx.currentTime, m = this.master;
    if (kind === 'head') { this._tone(t, 0.12, m, { type: 'sine', f0: 1850, gain: 0.18 }); this._tone(t + 0.03, 0.1, m, { type: 'sine', f0: 2700, gain: 0.08 }); }
    else if (kind === 'kill') { this._tone(t, 0.09, m, { type: 'triangle', f0: 880, gain: 0.2 }); this._tone(t + 0.08, 0.14, m, { type: 'triangle', f0: 1320, gain: 0.2 }); }
    else if (kind === 'armorBreak') { this._noise(t, 0.2, m, { type: 'bandpass', f0: 2600, q: 2, gain: 0.3 }); this._tone(t, 0.18, m, { type: 'triangle', f0: 600, f1: 300, gain: 0.15 }); }
    else if (kind === 'revive') { this._tone(t, 0.12, m, { type: 'sine', f0: 520, f1: 1040, gain: 0.15 }); }
  }

  explosion(pos) {
    if (!this.ok) return;
    const { out, t, d } = this._at(pos, 1.3);
    this._noise(t, 0.9, out, { type: 'lowpass', f0: 2600, f1: 140, gain: 0.9, attack: 0.004 });
    this._tone(t, 0.6, out, { f0: 85, f1: 28, gain: 0.9 });
    this._noise(t + 0.05, 0.5, out, { type: 'highpass', f0: 2500, gain: 0.15 * Math.max(0.1, 1 - d / 30) });
  }

  material(mat, pos, gain = 0.7) {
    if (!this.ok) return;
    const { out, t } = this._at(pos, gain);
    switch (mat) {
      case 'glass':
        for (let i = 0; i < 6; i++) this._tone(t + Math.random() * 0.15, 0.25, out, { type: 'triangle', f0: 2800 + Math.random() * 3500, gain: 0.08 });
        this._noise(t, 0.25, out, { type: 'highpass', f0: 4000, gain: 0.3 });
        break;
      case 'wood':
        this._noise(t, 0.18, out, { type: 'bandpass', f0: 420, q: 2, gain: 0.6 });
        this._tone(t, 0.12, out, { type: 'triangle', f0: 180, f1: 110, gain: 0.3 });
        break;
      case 'steel':
        this._tone(t, 0.7, out, { type: 'sine', f0: 880, gain: 0.18 });
        this._tone(t, 0.55, out, { type: 'sine', f0: 1370, gain: 0.12 });
        this._tone(t, 0.4, out, { type: 'triangle', f0: 2240, gain: 0.06 });
        break;
      case 'dirt': case 'ground':
        this._noise(t, 0.35, out, { type: 'lowpass', f0: 500, f1: 150, gain: 0.5 });
        break;
      default: // concrete / rock / static
        this._noise(t, 0.3, out, { type: 'bandpass', f0: 700, q: 1, gain: 0.4 });
        for (let i = 0; i < 4; i++) this._noise(t + 0.1 + Math.random() * 0.4, 0.05, out, { type: 'bandpass', f0: 1500, q: 2, gain: 0.15 });
    }
  }

  crumble(pos, count) { // 大块结构脱落
    if (!this.ok) return;
    const { out, t } = this._at(pos, Math.min(1.2, 0.3 + count * 0.04));
    this._noise(t + 0.1, 1.2, out, { type: 'lowpass', f0: 800, f1: 100, gain: 0.7, attack: 0.05 });
    for (let i = 0; i < Math.min(10, count); i++) this._noise(t + 0.2 + Math.random() * 0.9, 0.08, out, { type: 'bandpass', f0: 500 + Math.random() * 800, q: 1.5, gain: 0.3 });
  }

  dash() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this._noise(t, 0.16, this.master, { type: 'bandpass', f0: 500, f1: 3200, q: 1.2, gain: 0.5, attack: 0.01 });
    this._tone(t, 0.12, this.master, { type: 'sine', f0: 220, f1: 660, gain: 0.08 });
  }
  dashEnd() {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this._tone(t, 0.14, this.master, { f0: 110, f1: 45, gain: 0.35 });
    this._noise(t, 0.12, this.master, { type: 'lowpass', f0: 700, gain: 0.2 });
  }
  footstep(sprint) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this._noise(t, 0.07, this.master, { type: 'lowpass', f0: 380 + Math.random() * 200, gain: sprint ? 0.2 : 0.13 });
  }
  jump() { if (this.ok) this._noise(this.ctx.currentTime, 0.08, this.master, { type: 'lowpass', f0: 600, gain: 0.12 }); }
  land(k) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this._noise(t, 0.15, this.master, { type: 'lowpass', f0: 400, gain: 0.25 + k * 0.3 });
    this._tone(t, 0.12, this.master, { f0: 90, f1: 40, gain: 0.2 + k * 0.3 });
  }
  reload(stage) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const f = stage === 0 ? 900 : stage === 1 ? 1400 : 2000;
    this._tone(t, 0.05, this.master, { type: 'square', f0: f, gain: 0.06 });
    this._noise(t, 0.06, this.master, { type: 'bandpass', f0: f * 1.5, q: 3, gain: 0.25 });
  }
  // 换弹各阶段的机械声
  reloadSfx(name, delay = 0) {
    if (!this.ok) return;
    const t = this.ctx.currentTime + delay, m = this.master;
    switch (name) {
      case 'magOut':
        this._tone(t, 0.04, m, { type: 'square', f0: 1300, gain: 0.05 });
        this._noise(t, 0.12, m, { type: 'bandpass', f0: 1800, q: 2, gain: 0.3 });
        break;
      case 'magIn':
        this._noise(t, 0.08, m, { type: 'bandpass', f0: 1200, q: 2.5, gain: 0.35 });
        this._tone(t + 0.02, 0.05, m, { type: 'square', f0: 900, gain: 0.06 });
        break;
      case 'slap':
        this._noise(t, 0.09, m, { type: 'lowpass', f0: 900, gain: 0.45 });
        this._tone(t, 0.06, m, { type: 'triangle', f0: 320, f1: 160, gain: 0.25 });
        break;
      case 'boltBack':
        this._noise(t, 0.1, m, { type: 'bandpass', f0: 2400, q: 3, gain: 0.3 });
        this._tone(t, 0.05, m, { type: 'square', f0: 700, f1: 500, gain: 0.05 });
        break;
      case 'boltFwd':
        this._noise(t, 0.08, m, { type: 'bandpass', f0: 1600, q: 2, gain: 0.45 });
        this._tone(t, 0.05, m, { type: 'square', f0: 1900, gain: 0.07 });
        break;
      case 'magLand':
        this._noise(t, 0.12, m, { type: 'bandpass', f0: 700, q: 1.5, gain: 0.25 });
        this._tone(t, 0.18, m, { type: 'triangle', f0: 1100, gain: 0.04 });
        break;
    }
  }
  empty() { if (this.ok) this._tone(this.ctx.currentTime, 0.03, this.master, { type: 'square', f0: 2600, gain: 0.05 }); }
  hitmarker() { if (this.ok) this._tone(this.ctx.currentTime, 0.05, this.master, { type: 'triangle', f0: 1700, gain: 0.06 }); }
}
