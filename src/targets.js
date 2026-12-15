// 人形靶（低多边形方块人）：模块化身体 + 独立插板。
// 三套互相独立的数值：
//   生命值 health        —— 归零记一次「击杀」（靶子不倒，便于继续测试破坏）
//   身体结构 struct       —— 每个部件有自己的结构耐久，打断后脱落；全身累计达到 bodyDurability 时彻底破坏
//   插板耐久 armor.dur    —— 每块插板单独计算，按穿甲等级判定击穿 / 被挡
// 部件之间按连接关系组成一棵树，以两条小腿为接地的根：断在哪里，哪里以外的部分就整体掉下来。
import * as THREE from 'three';
import { CFG } from './config.js';
import { rayAABB } from './collision.js';

const rand = (a, b) => a + Math.random() * (b - a);

const PARTS = [
  { key: 'legLowerL', label: '左小腿', cat: 'limb', hp: 'legLower', col: 'pants', min: [-0.38, 0, -0.17], max: [-0.02, 0.4, 0.17], ground: true },
  { key: 'legUpperL', label: '左大腿', cat: 'limb', hp: 'legUpper', col: 'pants', min: [-0.38, 0.4, -0.17], max: [-0.02, 0.8, 0.17] },
  { key: 'legLowerR', label: '右小腿', cat: 'limb', hp: 'legLower', col: 'pants', min: [0.02, 0, -0.17], max: [0.38, 0.4, 0.17], ground: true },
  { key: 'legUpperR', label: '右大腿', cat: 'limb', hp: 'legUpper', col: 'pants', min: [0.02, 0.4, -0.17], max: [0.38, 0.8, 0.17] },
  { key: 'pelvis', label: '骨盆', cat: 'torso', zone: 'stomach', hp: 'pelvis', col: 'pants', min: [-0.4, 0.8, -0.2], max: [0.4, 1.0, 0.2] },
  { key: 'abdomen', label: '腹部', cat: 'torso', zone: 'stomach', hp: 'abdomen', col: 'shirt', min: [-0.4, 1.0, -0.2], max: [0.4, 1.2, 0.2] },
  { key: 'chest', label: '胸部', cat: 'torso', zone: 'chest', hp: 'chest', col: 'shirt', min: [-0.4, 1.2, -0.2], max: [0.4, 1.5, 0.2] },
  { key: 'head', label: '头部', cat: 'head', zone: 'head', hp: 'head', col: 'skin', min: [-0.19, 1.52, -0.19], max: [0.19, 1.9, 0.19] },
  { key: 'armUpperL', label: '左上臂', cat: 'limb', hp: 'armUpper', col: 'shirt', min: [-0.78, 1.13, -0.17], max: [-0.44, 1.5, 0.17] },
  { key: 'armLowerL', label: '左前臂', cat: 'limb', hp: 'armLower', col: 'skin', min: [-0.78, 0.76, -0.17], max: [-0.44, 1.13, 0.17] },
  { key: 'armUpperR', label: '右上臂', cat: 'limb', hp: 'armUpper', col: 'shirt', min: [0.44, 1.13, -0.17], max: [0.78, 1.5, 0.17] },
  { key: 'armLowerR', label: '右前臂', cat: 'limb', hp: 'armLower', col: 'skin', min: [0.44, 0.76, -0.17], max: [0.78, 1.13, 0.17] },
];
const LINKS = [
  ['legLowerL', 'legUpperL'], ['legUpperL', 'pelvis'], ['legLowerR', 'legUpperR'], ['legUpperR', 'pelvis'],
  ['pelvis', 'abdomen'], ['abdomen', 'chest'], ['chest', 'head'],
  ['chest', 'armUpperL'], ['armUpperL', 'armLowerL'], ['chest', 'armUpperR'], ['armUpperR', 'armLowerR'],
];
// 插板：前胸 2 块、后背 2 块（主插板），左右侧板、肩板、裆部（小插板），头盔。侧面只有窄侧板。
const ARMOR = {
  frontUpper: { label: '前胸上插板', kind: 'main', part: 'chest', min: [-0.34, 1.21, 0.2], max: [0.34, 1.48, 0.25] },
  frontLower: { label: '前胸下插板', kind: 'main', part: 'abdomen', min: [-0.34, 0.99, 0.2], max: [0.34, 1.19, 0.25] },
  backUpper: { label: '后背上插板', kind: 'main', part: 'chest', min: [-0.34, 1.21, -0.25], max: [0.34, 1.48, -0.2] },
  backLower: { label: '后背下插板', kind: 'main', part: 'abdomen', min: [-0.34, 0.99, -0.25], max: [0.34, 1.19, -0.2] },
  sideL: { label: '左侧插板', kind: 'small', part: 'chest', min: [-0.44, 1.0, -0.13], max: [-0.405, 1.42, 0.13] },
  sideR: { label: '右侧插板', kind: 'small', part: 'chest', min: [0.405, 1.0, -0.13], max: [0.44, 1.42, 0.13] },
  shoulderL: { label: '左肩甲', kind: 'small', part: 'armUpperL', min: [-0.8, 1.45, -0.18], max: [-0.42, 1.54, 0.18] },
  shoulderR: { label: '右肩甲', kind: 'small', part: 'armUpperR', min: [0.42, 1.45, -0.18], max: [0.8, 1.54, 0.18] },
  groin: { label: '裆部护板', kind: 'small', part: 'pelvis', min: [-0.2, 0.81, 0.2], max: [0.2, 0.97, 0.24] },
  helmet: { label: '头盔', kind: 'helmet', part: 'head', min: [-0.22, 1.72, -0.22], max: [0.22, 1.97, 0.22] },
};
export const KITS = {
  none: { name: '无护甲' },
  lv3: { name: '三级插板', frontUpper: 3, frontLower: 3, backUpper: 3, backLower: 3 },
  lv4: { name: '四级全套', frontUpper: 4, frontLower: 4, backUpper: 4, backLower: 4, sideL: 4, sideR: 4, groin: 3, helmet: 3 },
  lv5: { name: '五级重甲', frontUpper: 5, frontLower: 5, backUpper: 5, backLower: 5, sideL: 5, sideR: 5, shoulderL: 4, shoulderR: 4, groin: 4, helmet: 4 },
};
const CLASS_COL = { 2: 0x9aa0a6, 3: 0x5aa05a, 4: 0x3d7bd8, 5: 0x9a5ad8 };
const SKIN = 0xf2c99a;

function faceTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#f2c99a'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#1b1b1b';
  g.fillRect(18, 22, 7, 10); g.fillRect(39, 22, 7, 10);
  g.fillRect(24, 44, 16, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let _faceTex = null;

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _Y = new THREE.Vector3(0, 1, 0);

function boxDist(p, mn, mx) {
  let s = 0;
  for (let a = 0; a < 3; a++) {
    const v = p[a];
    if (v < mn[a]) s += (mn[a] - v) ** 2; else if (v > mx[a]) s += (v - mx[a]) ** 2;
  }
  return Math.sqrt(s);
}

class Dummy {
  constructor(sys, o) {
    this.sys = sys;
    this.name = o.name;
    this.kitKey = o.kit || 'none';
    this.spawn = new THREE.Vector3(o.x, 0, o.z);
    this.yaw0 = o.yaw || 0;
    this.move = o.move || null;
    this.colors = { shirt: o.shirt ?? 0x3f6fb0, pants: o.pants ?? 0x3a3f4a, skin: SKIN };
    this.group = new THREE.Group();
    sys.scene.add(this.group);
    if (!_faceTex) _faceTex = faceTexture();
    this.parts = {};
    for (const P of PARTS) {
      const size = [P.max[0] - P.min[0], P.max[1] - P.min[1], P.max[2] - P.min[2]];
      const center = [(P.min[0] + P.max[0]) / 2, (P.min[1] + P.max[1]) / 2, (P.min[2] + P.max[2]) / 2];
      const color = this.colors[P.col];
      const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
      let m;
      if (P.key === 'head') {
        const face = new THREE.MeshStandardMaterial({ map: _faceTex, roughness: 0.8 });
        m = new THREE.Mesh(new THREE.BoxGeometry(size[0] - 0.01, size[1] - 0.01, size[2] - 0.01), [mat, mat, mat, mat, face, mat]);
        m.userData.mats = [mat, face];
      } else {
        m = new THREE.Mesh(new THREE.BoxGeometry(size[0] - 0.01, size[1] - 0.01, size[2] - 0.01), mat);
        m.userData.mats = [mat];
      }
      m.position.fromArray(center);
      m.castShadow = true; m.receiveShadow = true;
      this.group.add(m);
      this.parts[P.key] = { ...P, hpKey: P.hp, size, center, color, mesh: m, hp: 0, hpMax: 0, state: 'ok' };
    }
    // 插板载具（只有前后与肩带，侧面明显没有覆盖）
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x3b4232, roughness: 0.9 });
    for (const sx of [-1, 1]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.44), strapMat);
      s.position.set(sx * 0.22, 1.505, 0);
      this.group.add(s);
      this.parts.chest.mesh.attach(s);
    }
    this.armor = {};
    for (const [key, A] of Object.entries(ARMOR)) {
      const size = [A.max[0] - A.min[0], A.max[1] - A.min[1], A.max[2] - A.min[2]];
      const mat = new THREE.MeshStandardMaterial({ color: 0x3b4232, roughness: 0.75, metalness: 0.1 });
      const m = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
      m.position.set((A.min[0] + A.max[0]) / 2, (A.min[1] + A.max[1]) / 2, (A.min[2] + A.max[2]) / 2);
      m.castShadow = true;
      this.group.add(m);
      this.armor[key] = { key, ...A, size, mesh: m, cls: 0, dur: 0, durMax: 0, alive: false };
    }
    // 头顶标签（名字 + 生命 / 结构 / 插板）
    this.labelCanvas = document.createElement('canvas');
    this.labelCanvas.width = 256; this.labelCanvas.height = 96;
    this.labelTex = new THREE.CanvasTexture(this.labelCanvas);
    this.labelTex.colorSpace = THREE.SRGBColorSpace;
    this.label = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.labelTex, transparent: true, depthWrite: false }));
    this.label.scale.set(1.3, 0.49, 1);
    sys.scene.add(this.label);
    this.flashes = [];
    this.reset();
  }

  reset() {
    const T = CFG.targets;
    this.hp = T.health;
    this.struct = 0;
    this.dead = false;
    this.destroyed = false;
    this.respawnT = 0;
    this.stats = { hits: 0, head: 0, torso: 0, limb: 0, armorHits: 0, partsDestroyed: 0, kills: 0, damage: 0, weapon: '' };
    for (const p of Object.values(this.parts)) {
      p.hpMax = p.hp = T.partHp[p.hpKey];
      p.state = 'ok';
      p.mesh.visible = true;
      for (const m of p.mesh.userData.mats) { if (!m.map) m.color.setHex(p.color); m.emissive.setHex(0); }
    }
    const kit = KITS[this.kitKey] || KITS.none;
    for (const a of Object.values(this.armor)) {
      const cls = kit[a.key] || 0;
      a.cls = cls;
      a.alive = cls > 0;
      a.mesh.visible = a.alive;
      if (!cls) continue;
      a.durMax = a.kind === 'helmet' ? T.helmetDurability['lv' + cls] : T.plateDurability['lv' + cls] * (a.kind === 'small' ? T.smallPlateMul : 1);
      a.dur = a.durMax;
      a.mesh.material.color.set(0x3b4232).lerp(new THREE.Color(CLASS_COL[cls]), 0.55);
      a.baseColor = a.mesh.material.color.clone();
    }
    this.pos = this.spawn.clone();
    this.yaw = this.yaw0;
    this.phase = 0;
    this.vy = 0;
    this.group.visible = true;
    this.group.quaternion.identity();
    this._ground(true);
    this.dirty = true;
  }

  get active() { return !this.destroyed; }
  get center() { return _v.set(this.pos.x, this.pos.y + 1.0, this.pos.z); }

  _ground(snap) {
    const W = this.sys.world;
    const o = new THREE.Vector3(this.pos.x, this.pos.y + 1.2, this.pos.z);
    const h = W.raycast(o, new THREE.Vector3(0, -1, 0), 20);
    const gy = h ? h.point.y : this.pos.y - 30;
    if (snap || gy > this.pos.y - 0.02) { this.pos.y = Math.max(gy, snap ? gy : this.pos.y); this.vy = 0; return; }
    this.vy -= 20 * this.sys.dt;
    this.pos.y = Math.max(gy, this.pos.y + this.vy * this.sys.dt);
    if (this.pos.y <= gy) this.vy = 0;
  }

  armorRatio() {
    let d = 0, m = 0;
    for (const a of Object.values(this.armor)) if (a.cls) { d += a.alive ? a.dur : 0; m += a.durMax; }
    return m ? d / m : null;
  }

  // 局部 ↔ 世界
  toLocal(p, out) {
    out.set(p.x - this.pos.x, p.y - this.pos.y, p.z - this.pos.z);
    _q.setFromAxisAngle(_Y, -this.yaw);
    return out.applyQuaternion(_q);
  }
  toWorld(p, out) {
    _q.setFromAxisAngle(_Y, this.yaw);
    return out.copy(p).applyQuaternion(_q).add(this.pos);
  }
  dirToWorld(n) {
    _q.setFromAxisAngle(_Y, this.yaw);
    return new THREE.Vector3(n[0], n[1], n[2]).applyQuaternion(_q);
  }
}

export class TargetSystem {
  constructor(scene, world, fx) {
    this.scene = scene;
    this.world = world;
    this.fx = fx;
    this.dt = 1 / 60;
    this.list = [];
    this.onEvent = null; // (type, data)
    this.lastHit = null;
    this._lo = new THREE.Vector3(); this._ld = new THREE.Vector3();
    // —— 出生点附近一排（打开就能看到）——
    this.add({ name: '靶 A', x: -3, z: -3, kit: 'none', shirt: 0x3f6fb0 });
    this.add({ name: '靶 B', x: 0.5, z: -3, kit: 'lv3', shirt: 0x6a8a3a });
    this.add({ name: '靶 C', x: 4, z: -3, kit: 'lv4', shirt: 0x8a5a3a });
    // —— 右侧靶场（x 24~36）——
    this.add({ name: '靶 D', x: 26, z: 20, kit: 'lv5', shirt: 0x5a3a8a });
    this.add({ name: '靶 E · 转台', x: 30, z: 20, kit: 'lv4', shirt: 0x8a3a5a, move: { type: 'spin', w: 0.6 } });
    this.add({ name: '靶 F', x: 34, z: 20, kit: 'lv3', shirt: 0x3a7a7a });
    this.add({ name: '靶 G · 移动', x: 30, z: 8, kit: 'lv3', shirt: 0x7a7a3a, move: { type: 'strafe', amp: 4.5, speed: 2.6 } });
    this.add({ name: '靶 H · 快速', x: 30, z: -4, kit: 'none', shirt: 0xb05a3a, move: { type: 'strafe', amp: 5, speed: 4 } });
    this.add({ name: '靶 I · 48m', x: 30, z: -16, kit: 'lv4', shirt: 0x4a4a4a });
  }

  add(o) { const d = new Dummy(this, o); this.list.push(d); return d; }

  // —— 射线检测：返回 { t, point, normal, target, part, armor } ——
  raycast(o, dir, maxT) {
    let best = maxT, hit = null;
    const n = [0, 0, 0], lo = this._lo, ld = this._ld;
    for (const d of this.list) {
      if (!d.active) continue;
      const c = d.center;
      const ox = c.x - o.x, oy = c.y - o.y, oz = c.z - o.z;
      const tc = ox * dir.x + oy * dir.y + oz * dir.z;
      if (tc < -1.4 || tc - 1.4 > best) continue;
      if (ox * ox + oy * oy + oz * oz - tc * tc > 1.4 * 1.4) continue;
      d.toLocal(o, lo);
      _q.setFromAxisAngle(_Y, -d.yaw);
      ld.copy(dir).applyQuaternion(_q);
      const la = [lo.x, lo.y, lo.z], da = [ld.x, ld.y, ld.z];
      let bt = best, bp = null, ba = null, bn = null;
      for (const p of Object.values(d.parts)) {
        if (p.state !== 'ok') continue;
        const t = rayAABB(la, da, bt, p, n);
        if (t >= 0 && t < bt) { bt = t; bp = p; ba = null; bn = n.slice(); }
      }
      for (const a of Object.values(d.armor)) {
        if (!a.alive) continue;
        const t = rayAABB(la, da, bt, a, n);
        if (t >= 0 && t < bt) { bt = t; ba = a; bn = n.slice(); }
      }
      if (!bp && !ba) continue;
      if (ba) {
        // 插板后面的身体部件（击穿后伤害落在这里）
        let pt = Infinity, pp = null;
        for (const p of Object.values(d.parts)) {
          if (p.state !== 'ok') continue;
          const t = rayAABB(la, da, bt + 1.5, p, null);
          if (t >= bt - 1e-4 && t < pt) { pt = t; pp = p; }
        }
        bp = pp || d.parts[ba.part];
        if (bp.state !== 'ok') continue;
      }
      best = bt;
      const nw = d.dirToWorld(bn);
      hit = { t: bt, point: new THREE.Vector3(o.x + dir.x * bt, o.y + dir.y * bt, o.z + dir.z * bt), normal: [nw.x, nw.y, nw.z], target: d, part: bp, armor: ba, mat: ba ? 'armor' : 'flesh' };
    }
    return hit;
  }

  _lifeMul(part, shot) {
    const T = CFG.targets;
    if (part.cat === 'head') return shot.headMul ?? 2;
    if (part.cat === 'limb') return shot.limbMul ?? 0.65;
    return part.zone === 'chest' ? T.chestMul : T.stomachMul;
  }

  // —— 子弹（或机炮直接命中）——
  applyHit(hit, shot, dir) {
    const T = CFG.targets, d = hit.target, part = hit.part, a = hit.armor;
    let lifeMul = this._lifeMul(part, shot), structMul = 1, blocked = false, armorBroken = false;
    if (a) {
      const cls = a.cls - (a.dur / a.durMax < T.worndown ? 1 : 0);
      const pen = shot.penetration;
      if (pen > cls) lifeMul *= T.penOverMul;
      else if (pen === cls) lifeMul *= T.penEqualMul;
      else { lifeMul *= T.blockedDamage; blocked = true; }
      structMul = blocked ? T.armorStructMul : 0.8;
      armorBroken = this._damageArmor(d, a, shot.damage * shot.armorDamage * (blocked ? 1 : 0.75), dir);
      d.stats.armorHits++;
    }
    const life = shot.damage * lifeMul, struct = shot.damage * structMul;
    d.stats.hits++;
    d.stats[part.cat === 'head' ? 'head' : part.cat === 'limb' ? 'limb' : 'torso']++;
    d.stats.weapon = shot.weaponName || '';
    this._flash(d, part.mesh);
    const killed = this._damageLife(d, life);
    const broke = this._damagePart(d, part, struct, hit.point, dir);
    this._addStruct(d, struct, hit.point);
    this.lastHit = d;
    d.dirty = true;
    return { target: d, dmg: life, part, armor: a, blocked, armorBroken, killed, partBroken: broke, destroyed: d.destroyed };
  }

  // —— 机炮爆炸：对范围内所有靶子的生命、结构、每块插板分别结算 ——
  applyExplosion(point, radius) {
    const T = CFG.targets;
    const results = [];
    const lp = new THREE.Vector3();
    for (const d of this.list) {
      if (!d.active) continue;
      d.toLocal(point, lp);
      const la = [lp.x, lp.y, lp.z];
      const dist = boxDist(la, [-0.8, 0, -0.26], [0.8, 1.97, 0.26]);
      if (dist > radius) continue;
      const k = Math.pow(1 - dist / radius, 1.2);
      // 主插板完好的比例越高，承受的生命伤害越低
      let cov = 0, cm = 0;
      for (const a of Object.values(d.armor)) if (a.kind === 'main' && a.cls) { cm++; if (a.alive) cov++; }
      const armorK = cm ? 1 - 0.35 * cov / cm : 1;
      for (const a of Object.values(d.armor)) {
        if (!a.alive) continue;
        const pk = Math.pow(Math.max(0, 1 - boxDist(la, a.min, a.max) / radius), 1.2);
        if (pk > 0) this._damageArmor(d, a, T.explosionDamage * T.explosionPlate * pk, null, point);
      }
      const life = T.explosionDamage * k * armorK;
      const killed = this._damageLife(d, life);
      // 部件的溅射结构伤害衰减得更快：主要伤到爆点附近的部件（机炮约 4~5 发彻底打碎一个人形靶）
      const pr = radius * T.explosionPartRadius;
      for (const p of Object.values(d.parts)) {
        if (p.state !== 'ok') continue;
        const pk = Math.pow(Math.max(0, 1 - boxDist(la, p.min, p.max) / pr), 1.5);
        if (pk > 0) this._damagePart(d, p, T.explosionStruct * T.explosionPartMul * pk, point, null);
      }
      this._addStruct(d, T.explosionStruct * k, point);
      d.stats.weapon = 'HC-30';
      this.lastHit = d;
      d.dirty = true;
      results.push({ target: d, dmg: life, killed, destroyed: d.destroyed });
    }
    return results;
  }

  _damageLife(d, dmg) {
    d.stats.damage += dmg;
    if (d.dead) return false;
    d.hp -= dmg;
    if (d.hp <= 0) { d.hp = 0; d.dead = true; d.stats.kills++; return true; }
    return false;
  }

  _damageArmor(d, a, loss, dir, from) {
    a.dur -= loss;
    if (a.dur > 0) {
      a.mesh.material.color.copy(a.baseColor).multiplyScalar(0.35 + 0.65 * a.dur / a.durMax);
      return false;
    }
    a.dur = 0;
    this._dropArmor(d, a, dir, from);
    if (this.onEvent) this.onEvent('armorBroken', { target: d, armor: a });
    return true;
  }

  _dropArmor(d, a, dir, from) {
    if (!a.alive) return;
    a.alive = false;
    a.mesh.visible = false;
    const c = d.toWorld(new THREE.Vector3((a.min[0] + a.max[0]) / 2, (a.min[1] + a.max[1]) / 2, (a.min[2] + a.max[2]) / 2), new THREE.Vector3());
    const v = dir ? dir.clone().multiplyScalar(1.5) : (from ? c.clone().sub(from).normalize().multiplyScalar(4) : new THREE.Vector3());
    v.y += 1.5;
    _q.setFromAxisAngle(_Y, d.yaw);
    this.fx.debris.spawn({
      pos: c, vel: v, size: new THREE.Vector3(a.size[0], a.size[1], a.size[2]), color: a.mesh.material.color.getHex(),
      bounce: 0.3, friction: 0.6, tier: 'large', life: CFG.targets.detachedLife, spin: 4, quat: _q.clone(),
    });
  }

  _flash(d, mesh) {
    for (const m of mesh.userData.mats) m.emissive.setHex(0x661a10);
    d.flashes.push({ mesh, t: 0.09 });
  }

  // 部件结构伤害；打断返回 true
  _damagePart(d, p, dmg, from, dir) {
    if (p.state !== 'ok' || dmg <= 0) return false;
    p.hp -= dmg;
    if (p.hp > 0) {
      const k = Math.max(0, p.hp / p.hpMax);
      for (const m of p.mesh.userData.mats) if (!m.map) m.color.setHex(p.color).multiplyScalar(0.55 + 0.45 * k);
      return false;
    }
    p.hp = 0;
    this._breakPart(d, p, from, dir);
    this._connectivity(d, from);
    return true;
  }

  _breakPart(d, p, from, dir) {
    p.state = 'broken';
    p.mesh.visible = false;
    d.stats.partsDestroyed++;
    const c = d.toWorld(new THREE.Vector3(p.center[0], p.center[1], p.center[2]), new THREE.Vector3());
    const n = 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      const s = Math.min(p.size[0], p.size[1], p.size[2]) * rand(0.4, 0.65);
      const v = new THREE.Vector3(rand(-2, 2), rand(1, 4), rand(-2, 2));
      if (from) v.add(c.clone().sub(from).normalize().multiplyScalar(rand(2, 5)));
      if (dir) v.addScaledVector(dir, 2);
      this.fx.debris.spawn({
        pos: c.clone().add(new THREE.Vector3(rand(-0.1, 0.1), rand(-0.1, 0.1), rand(-0.1, 0.1))), vel: v,
        size: new THREE.Vector3(s * rand(0.8, 1.2), s * rand(0.8, 1.2), s * rand(0.8, 1.2)),
        color: new THREE.Color(p.color).multiplyScalar(rand(0.7, 1)).getHex(), bounce: 0.2, friction: 0.8, tier: 'medium', life: 12, spin: 8,
      });
    }
    for (const a of Object.values(d.armor)) if (a.alive && a.part === p.key) this._dropArmor(d, a, dir, from);
    if (p.key === 'head' || p.key === 'chest') this._kill(d);
    if (this.onEvent) this.onEvent('partBroken', { target: d, part: p, point: c });
  }

  _kill(d) {
    if (d.dead) return;
    d.hp = 0; d.dead = true; d.stats.kills++;
    if (this.onEvent) this.onEvent('kill', { target: d });
  }

  // 从接地的小腿出发做连通性搜索；断开的部件作为可继续被破坏的物理碎块掉落
  _connectivity(d, from) {
    const ok = (k) => d.parts[k].state === 'ok';
    const seen = new Set();
    const stack = [];
    for (const p of Object.values(d.parts)) if (p.ground && ok(p.key)) { seen.add(p.key); stack.push(p.key); }
    while (stack.length) {
      const k = stack.pop();
      for (const [a, b] of LINKS) {
        const o = a === k ? b : b === k ? a : null;
        if (o && ok(o) && !seen.has(o)) { seen.add(o); stack.push(o); }
      }
    }
    let any = false;
    for (const p of Object.values(d.parts)) {
      if (p.state !== 'ok' || seen.has(p.key)) continue;
      this._detach(d, p, from, 1);
      any = true;
    }
    if (any && this.onEvent) this.onEvent('detach', { target: d });
    if (seen.size === 0) this._destroy(d, null);
  }

  _detach(d, p, from, power) {
    p.state = 'detached';
    p.mesh.visible = false;
    const c = d.toWorld(new THREE.Vector3(p.center[0], p.center[1], p.center[2]), new THREE.Vector3());
    const v = new THREE.Vector3(rand(-0.6, 0.6), rand(0, 1), rand(-0.6, 0.6));
    if (from) v.add(c.clone().sub(from).setY(0).normalize().multiplyScalar(rand(1, 3) * power)).add(new THREE.Vector3(0, power * rand(1, 3), 0));
    _q.setFromAxisAngle(_Y, d.yaw);
    this.fx.debris.spawn({
      pos: c, vel: v, size: new THREE.Vector3(p.size[0] - 0.01, p.size[1] - 0.01, p.size[2] - 0.01),
      color: p.key === 'head' ? SKIN : p.color, bounce: 0.2, friction: 0.75, tier: 'large',
      life: CFG.targets.detachedLife, spin: 1.5 + power, quat: _q.clone(),
      tag: { kind: 'limb', hp: Math.max(25, p.hp), color: p.color, label: p.label, target: d },
    });
    for (const a of Object.values(d.armor)) if (a.alive && a.part === p.key) this._dropArmor(d, a, null, from);
    if (p.key === 'head' || p.key === 'chest') this._kill(d);
  }

  _addStruct(d, s, from) {
    d.struct += s;
    if (!d.destroyed && d.struct >= CFG.targets.bodyDurability) this._destroy(d, from);
  }

  // 彻底破坏：剩下的部件全部炸散
  _destroy(d, from) {
    if (d.destroyed) return;
    for (const p of Object.values(d.parts)) if (p.state === 'ok') this._detach(d, p, from || d.center.clone(), 2.2);
    for (const a of Object.values(d.armor)) if (a.alive) this._dropArmor(d, a, null, from || d.center.clone());
    this._kill(d);
    d.destroyed = true;
    d.respawnT = CFG.targets.respawnTime;
    d.dirty = true;
    if (this.onEvent) this.onEvent('destroyed', { target: d });
  }

  // 脱落的肢体被继续命中
  damageLimbDebris(deb, dmg, point) {
    const tag = deb.tag;
    tag.hp -= dmg;
    if (tag.hp > 0) return false;
    this.fx.debris.remove(deb);
    for (let i = 0; i < 4; i++) {
      const s = Math.min(deb.size.x, deb.size.y, deb.size.z) * rand(0.35, 0.6);
      this.fx.debris.spawn({
        pos: deb.p.clone().add(new THREE.Vector3(rand(-0.08, 0.08), rand(0, 0.1), rand(-0.08, 0.08))),
        vel: deb.p.clone().sub(point).normalize().multiplyScalar(rand(1.5, 4)).add(new THREE.Vector3(0, rand(1, 3), 0)),
        size: new THREE.Vector3(s, s * rand(0.7, 1.2), s), color: new THREE.Color(tag.color).multiplyScalar(rand(0.7, 1)).getHex(),
        bounce: 0.2, friction: 0.8, tier: 'medium', life: 10, spin: 8,
      });
    }
    if (tag.target) tag.target.stats.partsDestroyed++;
    return true;
  }

  // 爆炸范围内脱落的肢体也会受损
  explodeLimbDebris(point, radius) {
    for (const deb of [...this.fx.debris.list]) {
      if (!deb.tag) continue;
      const dist = deb.p.distanceTo(point);
      if (dist < radius) this.damageLimbDebris(deb, CFG.targets.explosionStruct * Math.pow(1 - dist / radius, 1.2), point);
    }
  }

  // 按 0：复活准星指向的靶子（包括已经被彻底破坏、只剩出生点的）
  reviveAt(o, dir) {
    let best = null, bd = 2.2;
    for (const d of this.list) {
      for (const c of [d.center.clone(), d.spawn.clone().setY(d.spawn.y + 1)]) {
        const tc = Math.max(0, (c.x - o.x) * dir.x + (c.y - o.y) * dir.y + (c.z - o.z) * dir.z);
        const dist = Math.hypot(o.x + dir.x * tc - c.x, o.y + dir.y * tc - c.y, o.z + dir.z * tc - c.z) / Math.max(1, tc * 0.05);
        if (dist < bd) { bd = dist; best = d; }
      }
    }
    if (best) { best.reset(); this.lastHit = best; }
    return best;
  }

  // 简单的玩家阻挡（圆柱）
  pushOut(pos, radius) {
    for (const d of this.list) {
      if (!d.active || d.parts.pelvis.state !== 'ok') continue;
      if (pos.y > d.pos.y + 1.9 || pos.y + 1.8 < d.pos.y) continue;
      const dx = pos.x - d.pos.x, dz = pos.z - d.pos.z;
      const r = radius + 0.42, l = Math.hypot(dx, dz);
      if (l < r && l > 1e-4) { pos.x = d.pos.x + dx / l * r; pos.z = d.pos.z + dz / l * r; }
    }
  }

  _drawLabel(d) {
    const g = d.labelCanvas.getContext('2d');
    g.clearRect(0, 0, 256, 96);
    g.fillStyle = 'rgba(20,24,30,0.72)';
    g.beginPath(); g.roundRect(4, 4, 248, 88, 12); g.fill();
    g.fillStyle = d.dead ? '#ff7a5a' : '#ffd27a';
    g.font = 'bold 22px "Microsoft YaHei", sans-serif';
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(d.name + (d.destroyed ? ' · 已破坏' : d.dead ? ' · 已击杀' : ''), 14, 22);
    g.fillStyle = '#9fb0c4'; g.font = '15px "Microsoft YaHei", sans-serif';
    g.textAlign = 'right';
    g.fillText(KITS[d.kitKey].name, 242, 22);
    const bar = (y, k, col, label) => {
      g.fillStyle = '#ffffff22'; g.fillRect(60, y - 6, 182, 12);
      g.fillStyle = col; g.fillRect(60, y - 6, 182 * Math.max(0, Math.min(1, k)), 12);
      g.fillStyle = '#cdd6e0'; g.font = '13px "Microsoft YaHei", sans-serif'; g.textAlign = 'left';
      g.fillText(label, 14, y);
    };
    const T = CFG.targets;
    bar(46, d.hp / T.health, d.dead ? '#7a3a30' : '#5fd37a', '生命');
    bar(64, 1 - d.struct / T.bodyDurability, '#e0a040', '结构');
    const ar = d.armorRatio();
    if (ar !== null) bar(82, ar, '#5fa8ff', '插板');
    d.labelTex.needsUpdate = true;
  }

  update(dt) {
    this.dt = dt;
    for (const d of this.list) {
      for (let i = d.flashes.length - 1; i >= 0; i--) {
        const f = d.flashes[i];
        f.t -= dt;
        if (f.t <= 0) { for (const m of f.mesh.userData.mats) m.emissive.setHex(0); d.flashes.splice(i, 1); }
      }
      if (d.destroyed) {
        d.group.visible = false;
        d.respawnT -= dt;
        if (d.respawnT <= 0) d.reset();
      } else {
        if (d.move?.type === 'strafe') {
          d.phase += dt * d.move.speed / d.move.amp;
          d.pos.x = d.spawn.x + Math.sin(d.phase) * d.move.amp;
          d.pos.z = d.spawn.z;
        } else if (d.move?.type === 'spin') d.yaw += d.move.w * dt;
        d._ground(false);
        d.group.position.copy(d.pos);
        d.group.rotation.set(0, d.yaw, 0);
      }
      d.label.position.set(d.pos.x, d.pos.y + 2.4, d.pos.z);
      if (d.dirty) { d.dirty = false; this._drawLabel(d); }
    }
  }

  stats() {
    let alive = 0;
    for (const d of this.list) if (!d.destroyed) alive++;
    return { targets: this.list.length, targetsStanding: alive };
  }
}
