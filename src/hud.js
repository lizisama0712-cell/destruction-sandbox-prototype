// HUD：动态准星、命中标记（身体/爆头/插板/击杀）、伤害数字、武器槽位、弹药、位移冷却、
// 靶场伤害统计面板、击杀提示、倍镜遮罩、状态与性能信息。
import * as THREE from 'three';
import { CFG } from './config.js';
import { GUNS } from './guns.js';

const $ = (id) => document.getElementById(id);
const _v = new THREE.Vector3();

export class HUD {
  constructor() {
    this.ch = $('crosshair');
    this.lines = [...this.ch.querySelectorAll('.ch')];
    this.hm = $('hitmarker');
    this.ammo = $('ammo');
    this.ammoMax = $('ammo-max');
    this.reload = $('reload');
    this.wname = $('wname');
    this.wmode = $('wmode');
    this.wslots = $('wslots');
    this.dashFill = $('dash-fill');
    this.dashLabel = $('dash-label');
    this.status = $('status');
    this.fps = $('fps');
    this.speedlines = $('speedlines');
    this.scope = $('scope');
    this.tstats = $('tstats');
    this.feed = $('feed');
    this.hmT = 0;
    this.pulse = 0;
    this.frames = 0;
    this.fpsT = 0;
    this.lastFps = 0;
    this.statsT = 0;
    this.feedItems = [];
    // 伤害数字池
    const box = $('dmgnums');
    this.nums = [];
    for (let i = 0; i < 28; i++) {
      const el = document.createElement('div');
      el.className = 'dn';
      box.appendChild(el);
      this.nums.push({ el, t: 0, pos: new THREE.Vector3(), vy: 0 });
    }
    this.numIdx = 0;
    this._slotKey = '';
  }

  // kind: 'body' | 'head' | 'armor' | 'kill'
  hit(kind) {
    if (kind === true) kind = 'kill';
    if (kind === false || !kind) kind = 'body';
    this.hmT = kind === 'kill' ? 0.38 : 0.2;
    this.hm.className = 'hud ' + kind;
  }
  fireKick() { this.pulse = 1; }

  damage(pos, value, kind) {
    const n = this.nums[this.numIdx++ % this.nums.length];
    n.pos.copy(pos).add(_v.set((Math.random() - 0.5) * 0.3, 0.1, (Math.random() - 0.5) * 0.3));
    n.t = 0.9;
    n.el.textContent = typeof value === 'number' ? Math.max(1, Math.round(value)) : value;
    n.el.className = 'dn ' + (kind || '');
  }

  killFeed(text, cls = '') {
    const el = document.createElement('div');
    el.className = 'fi ' + cls;
    el.textContent = text;
    this.feed.prepend(el);
    this.feedItems.push({ el, t: 4 });
    while (this.feedItems.length > 6) this.feedItems.shift().el.remove();
  }

  showTarget() { this.statsT = 12; }

  _drawStats(d, weaponName) {
    const T = CFG.targets;
    const ar = d.armorRatio();
    const pct = (k) => `${Math.max(0, Math.round(k * 100))}%`;
    const rows = [
      ['当前武器', weaponName],
      ['命中次数', d.stats.hits],
      ['头部命中', d.stats.head],
      ['躯干命中', d.stats.torso],
      ['肢体命中', d.stats.limb],
      ['命中插板', d.stats.armorHits],
      ['插板剩余耐久', ar === null ? '无插板' : pct(ar)],
      ['生命值', `${Math.round(d.hp)} / ${T.health}`],
      ['结构完整度', pct(1 - d.struct / T.bodyDurability)],
      ['已破坏身体部件', d.stats.partsDestroyed],
      ['累计伤害', Math.round(d.stats.damage)],
    ];
    const plates = Object.values(d.armor).filter((a) => a.cls).map((a) =>
      `<span class="pl ${a.alive ? '' : 'broken'}" title="${a.label}">${a.label.replace('插板', '').replace('护板', '')} ${a.cls}级 ${a.alive ? Math.round(a.dur) : '碎'}</span>`).join('');
    this.tstats.innerHTML = `<div class="tt">${d.name}${d.destroyed ? ' · 已彻底破坏' : d.dead ? ' · 已击杀' : ''}</div>`
      + rows.map(([k, v]) => `<div class="tr"><span>${k}</span><b>${v}</b></div>`).join('')
      + (plates ? `<div class="pls">${plates}</div>` : '')
      + '<div class="th">准星对准靶子按 0 复活</div>';
  }

  update(dt, s, camera, target) {
    // 准星间距 = 扩散角对应的屏幕像素
    const focal = (innerHeight / 2) / Math.tan((s.fov * Math.PI / 180) / 2);
    const gap = Math.tan(s.spread * Math.PI / 180) * focal + 5 + this.pulse * 6;
    this.pulse = Math.max(0, this.pulse - dt * 10);
    const [t, r, b, l] = this.lines;
    t.style.transform = `translate(-50%, ${-gap - 10}px)`;
    b.style.transform = `translate(-50%, ${gap}px)`;
    l.style.transform = `translate(${-gap - 10}px, -50%)`;
    r.style.transform = `translate(${gap}px, -50%)`;
    this.ch.style.opacity = s.ads ? 0 : (s.sprint && !s.firing ? 0.35 : s.lower > 0.3 ? 0.3 : 1);
    this.scope.style.display = s.scoped ? 'block' : 'none';

    this.hmT = Math.max(0, this.hmT - dt);
    this.hm.style.opacity = this.hmT > 0 ? Math.min(1, this.hmT * 8) : 0;

    // 伤害数字（世界坐标 → 屏幕）
    for (const n of this.nums) {
      if (n.t <= 0) { if (n.el.style.display !== 'none') n.el.style.display = 'none'; continue; }
      n.t -= dt;
      n.pos.y += dt * 0.6;
      _v.copy(n.pos).project(camera);
      if (_v.z > 1) { n.el.style.display = 'none'; continue; }
      n.el.style.display = 'block';
      n.el.style.transform = `translate(${((_v.x * 0.5 + 0.5) * innerWidth).toFixed(0)}px, ${((-_v.y * 0.5 + 0.5) * innerHeight).toFixed(0)}px) translate(-50%, -50%)`;
      n.el.style.opacity = Math.min(1, n.t * 3).toFixed(2);
    }

    // 武器
    this.ammo.textContent = s.infinite ? '∞' : s.ammo;
    this.ammo.classList.toggle('low', !s.infinite && s.ammo <= s.mag * 0.2);
    this.ammoMax.textContent = '/ ' + s.mag;
    this.reload.style.display = s.reloading ? 'block' : 'none';
    if (s.reloading) this.reload.textContent = `${s.reloadEmpty ? '空仓换弹' : '战术换弹'} ${Math.round(s.reloadP * 100)}%`;
    this.wname.textContent = GUNS[s.weaponId].name;
    this.wmode.textContent = `${GUNS[s.weaponId].cls} · ${s.mode === 'semi' ? '半自动' : '全自动'}${s.suppressed ? ' · 消音' : ''}`;
    const key = s.slots.join(',') + '|' + s.slotIdx;
    if (key !== this._slotKey) {
      this._slotKey = key;
      this.wslots.innerHTML = s.slots.map((id, i) => `<div class="ws ${i === s.slotIdx ? 'cur' : ''}"><b>${i + 1}</b>${GUNS[id].name.split(' ')[0]}</div>`).join('');
    }

    const ready = s.dashCd <= 0;
    this.dashFill.style.width = `${(1 - s.dashCd / s.dashMax) * 100}%`;
    this.dashFill.classList.toggle('ready', ready);
    this.dashLabel.textContent = ready ? '位移 Q  就绪' : `位移 Q  ${s.dashCd.toFixed(1)}s`;

    this.speedlines.style.opacity = s.dashFx.toFixed(3);

    // 靶场统计
    this.statsT -= dt;
    if (target && this.statsT > 0) {
      this.tstats.style.display = 'block';
      this.tstats.style.opacity = Math.min(1, this.statsT).toFixed(2);
      this._drawStatsT = (this._drawStatsT || 0) - dt;
      if (this._drawStatsT <= 0) { this._drawStatsT = 0.1; this._drawStats(target, GUNS[s.weaponId].name); }
    } else this.tstats.style.display = 'none';

    for (let i = this.feedItems.length - 1; i >= 0; i--) {
      const f = this.feedItems[i];
      f.t -= dt;
      f.el.style.opacity = Math.min(1, f.t).toFixed(2);
      if (f.t <= 0) { f.el.remove(); this.feedItems.splice(i, 1); }
    }

    this.frames++;
    this.fpsT += dt;
    if (this.fpsT >= 0.5) { this.lastFps = Math.round(this.frames / this.fpsT); this.frames = 0; this.fpsT = 0; }
    const st = [];
    st.push(s.sprint ? '冲刺' : s.ads ? '开镜' : '行走');
    if (!s.grounded) st.push('空中');
    this.status.textContent = `${st.join(' · ')}   ${s.speed.toFixed(1)} m/s${s.imeWarn ? '   [检测到中文输入法，建议切回英文避免按空格跳出]' : ''}`;
    this.fps.textContent = `v0.3.2 · ${this.lastFps} FPS · 碎块 ${s.debris} · 粒子 ${s.particles} · 弹丸 ${s.projectiles}`;
  }
}
