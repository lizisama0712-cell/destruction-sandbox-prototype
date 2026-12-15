// 视觉特效：粒子（小碎屑/烟/火/火花）、刚体碎块（分级寿命）、弹痕贴花、闪光灯池。
// 性能分级：小碎屑 = 粒子；中/大碎块 = 简化刚体（球近似），有数量上限并回收最旧的。
import * as THREE from 'three';
import { CFG } from './config.js';
import { MATERIALS } from './materials.js';
import { rayAABB } from './collision.js';

const rand = (a, b) => a + Math.random() * (b - a);

// ———————————————————— 粒子 ————————————————————
const PARTICLE_VS = `
attribute float psize;
attribute vec4 pcolor;
varying vec4 vColor;
uniform float uScale;
void main() {
  vColor = pcolor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = psize * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const PARTICLE_FS = `
varying vec4 vColor;
uniform float uSoft;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, uSoft, d);
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class ParticleSystem {
  constructor(scene, cap, additive) {
    this.cap = cap;
    this.n = 0;
    const F = (k) => new Float32Array(cap * k);
    this.p = F(3); this.v = F(3); this.c0 = F(3); this.c1 = F(3);
    this.life = F(1); this.max = F(1); this.s0 = F(1); this.s1 = F(1);
    this.a0 = F(1); this.drag = F(1); this.grav = F(1); this.fadeIn = F(1);
    this.geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(F(3), 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(F(1), 1).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(F(4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.posAttr);
    this.geo.setAttribute('psize', this.sizeAttr);
    this.geo.setAttribute('pcolor', this.colAttr);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VS, fragmentShader: PARTICLE_FS,
      uniforms: { uScale: { value: 500 }, uSoft: { value: additive ? 0.0 : 0.15 } },
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points);
  }

  emit(o) {
    if (this.n >= Math.min(this.cap, CFG.debris.maxParticles / 2)) return;
    const i = this.n++;
    const i3 = i * 3;
    this.p[i3] = o.x; this.p[i3 + 1] = o.y; this.p[i3 + 2] = o.z;
    this.v[i3] = o.vx || 0; this.v[i3 + 1] = o.vy || 0; this.v[i3 + 2] = o.vz || 0;
    const c0 = o.c0, c1 = o.c1 || o.c0;
    this.c0[i3] = c0.r; this.c0[i3 + 1] = c0.g; this.c0[i3 + 2] = c0.b;
    this.c1[i3] = c1.r; this.c1[i3 + 1] = c1.g; this.c1[i3 + 2] = c1.b;
    this.life[i] = 0; this.max[i] = o.life;
    this.s0[i] = o.s0; this.s1[i] = o.s1 ?? o.s0;
    this.a0[i] = o.a ?? 1; this.drag[i] = o.drag ?? 0; this.grav[i] = o.grav ?? 0;
    this.fadeIn[i] = o.fadeIn ?? 0;
  }

  _copy(dst, src) {
    const d3 = dst * 3, s3 = src * 3;
    for (const arr of [this.p, this.v, this.c0, this.c1]) {
      arr[d3] = arr[s3]; arr[d3 + 1] = arr[s3 + 1]; arr[d3 + 2] = arr[s3 + 2];
    }
    for (const arr of [this.life, this.max, this.s0, this.s1, this.a0, this.drag, this.grav, this.fadeIn]) arr[dst] = arr[src];
  }

  update(dt, terrain) {
    const P = this.posAttr.array, S = this.sizeAttr.array, C = this.colAttr.array;
    let i = 0;
    while (i < this.n) {
      this.life[i] += dt;
      if (this.max[i] <= 0 || this.life[i] >= this.max[i]) { this.n--; if (i !== this.n) this._copy(i, this.n); continue; }
      const i3 = i * 3;
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.v[i3] *= dr; this.v[i3 + 1] = this.v[i3 + 1] * dr - this.grav[i] * dt; this.v[i3 + 2] *= dr;
      this.p[i3] += this.v[i3] * dt; this.p[i3 + 1] += this.v[i3 + 1] * dt; this.p[i3 + 2] += this.v[i3 + 2] * dt;
      if (terrain && this.p[i3 + 1] < terrain.maxY) {
        const sd = terrain.sample(this.p[i3], this.p[i3 + 1], this.p[i3 + 2]);
        if (sd > -0.02) { this.p[i3 + 1] += sd + 0.02; this.v[i3 + 1] = Math.abs(this.v[i3 + 1]) * 0.3; this.v[i3] *= 0.6; this.v[i3 + 2] *= 0.6; }
      }
      const t = this.life[i] / this.max[i];
      P[i3] = this.p[i3]; P[i3 + 1] = this.p[i3 + 1]; P[i3 + 2] = this.p[i3 + 2];
      S[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      const i4 = i * 4;
      C[i4] = this.c0[i3] + (this.c1[i3] - this.c0[i3]) * t;
      C[i4 + 1] = this.c0[i3 + 1] + (this.c1[i3 + 1] - this.c0[i3 + 1]) * t;
      C[i4 + 2] = this.c0[i3 + 2] + (this.c1[i3 + 2] - this.c0[i3 + 2]) * t;
      let a = this.a0[i] * (1 - t) * (1 - t);
      if (this.fadeIn[i] > 0) a *= Math.min(1, t / this.fadeIn[i]);
      C[i4 + 3] = a;
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    this.posAttr.needsUpdate = this.sizeAttr.needsUpdate = this.colAttr.needsUpdate = true;
  }
}

// ———————————————————— 刚体碎块 ————————————————————
const _qi = new THREE.Quaternion(), _lo = new THREE.Vector3(), _ld = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qd = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _e = new THREE.Euler();
const _col = new THREE.Color();
const _Y = new THREE.Vector3(0, 1, 0);
const _tn = new THREE.Vector3();

class DebrisSystem {
  constructor(scene, world, cap = 700) {
    this.world = world;
    this.cap = cap;
    this.list = [];
    this.free = [];
    for (let i = cap - 1; i >= 0; i--) this.free.push(i);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.1 });
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, cap);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < cap; i++) { this.mesh.setMatrixAt(i, _m); this.mesh.setColorAt(i, _col.set(0xffffff)); }
    scene.add(this.mesh);
    this._q = [];
  }

  spawn(o) {
    const limit = Math.max(1, Math.min(this.cap, Math.floor(CFG.debris.maxDebris || 1)));
    if ((this.list.length >= limit || this.free.length === 0) && this.list.length > 0) {
      // 回收最旧的非大型碎块（没有则回收最旧的）
      let idx = this.list.findIndex((d) => d.tier !== 'large' && !d.tag);
      if (idx < 0) idx = this.list.findIndex((d) => !d.tag);
      if (idx < 0) idx = 0;
      const old = this.list.splice(idx, 1)[0];
      this._hide(old.slot);
      this.free.push(old.slot);
    }
    if (this.free.length === 0) return null;
    const slot = this.free.pop();
    const d = {
      slot, tier: o.tier || 'medium',
      p: o.pos.clone(), v: o.vel.clone(),
      q: new THREE.Quaternion().setFromEuler(_e.set(rand(0, 6.28), rand(0, 6.28), rand(0, 6.28))),
      w: new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(o.spin ?? 10),
      size: o.size.clone(),
      r: Math.max(0.025, (o.size.x + o.size.y + o.size.z) / 6),
      rg: Math.max(0.025, (o.size.x + o.size.y + o.size.z) / 6), // 与地面接触半径，落稳后趋向真实半高
      bounce: o.bounce ?? 0.2, friction: o.friction ?? 0.7,
      life: 0, max: o.life ?? CFG.debris.mediumLife, sleep: false, still: 0,
      tag: o.tag || null, // 可被射击的碎块（例如脱落的肢体）：{ kind, hp, ... }
    };
    if (o.quat) d.q.copy(o.quat);
    this.mesh.setColorAt(slot, _col.set(o.color));
    this.mesh.instanceColor.needsUpdate = true;
    this.list.push(d);
    return d;
  }

  _hide(slot) { _m.makeScale(0, 0, 0); this.mesh.setMatrixAt(slot, _m); }

  remove(d) {
    const i = this.list.indexOf(d);
    if (i < 0) return;
    this.list.splice(i, 1);
    this._hide(d.slot);
    this.free.push(d.slot);
  }

  // 只检测带 tag 的碎块（有向包围盒）
  raycastTagged(o, dir, maxT) {
    let best = maxT, hit = null;
    for (const d of this.list) {
      if (!d.tag) continue;
      const hx = d.size.x / 2, hy = d.size.y / 2, hz = d.size.z / 2;
      const rr = Math.hypot(hx, hy, hz);
      const ox = d.p.x - o.x, oy = d.p.y - o.y, oz = d.p.z - o.z;
      const tc = ox * dir.x + oy * dir.y + oz * dir.z;
      if (tc < -rr || tc - rr > best) continue;
      if (ox * ox + oy * oy + oz * oz - tc * tc > rr * rr) continue;
      _qi.copy(d.q).invert();
      _lo.set(o.x - d.p.x, o.y - d.p.y, o.z - d.p.z).applyQuaternion(_qi);
      _ld.copy(dir).applyQuaternion(_qi);
      const n = [0, 0, 0];
      const t = rayAABB([_lo.x, _lo.y, _lo.z], [_ld.x, _ld.y, _ld.z], best, { min: [-hx, -hy, -hz], max: [hx, hy, hz] }, n);
      if (t >= 0 && t < best) {
        best = t;
        const nn = new THREE.Vector3(n[0], n[1], n[2]).applyQuaternion(d.q);
        hit = { t, debris: d, point: new THREE.Vector3(o.x + dir.x * t, o.y + dir.y * t, o.z + dir.z * t), normal: [nn.x, nn.y, nn.z], mat: 'flesh' };
      }
    }
    return hit;
  }

  impulse(center, radius, strength) {
    for (const d of this.list) {
      const dx = d.p.x - center.x, dy = d.p.y - center.y, dz = d.p.z - center.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > radius) continue;
      // 越大的碎块越"重"，被推得越近
      const k = strength * (1 - dist / radius) / (1 + d.r * 6) * rand(0.6, 1);
      const l = dist || 1;
      d.v.x += dx / l * k; d.v.y += Math.max(0, dy / l) * k + k * 0.4; d.v.z += dz / l * k;
      const sp = d.v.length();
      if (sp > 16) d.v.multiplyScalar(16 / sp);
      d.w.x += rand(-1, 1) * k * 2; d.w.z += rand(-1, 1) * k * 2;
      d.sleep = false; d.still = 0;
    }
  }

  update(dt) {
    const g = CFG.debris.gravity;
    const steps = dt > 1 / 50 ? 2 : 1;
    const h = dt / steps;
    let i = 0;
    while (i < this.list.length) {
      const d = this.list[i];
      d.life += dt;
      if (d.life >= d.max) { this._hide(d.slot); this.free.push(d.slot); this.list.splice(i, 1); continue; }
      if (!d.sleep) for (let s = 0; s < steps; s++) this._step(d, h, g);
      i++;
    }
    this._collidePairs();
    for (const d of this.list) {
      if (!d.sleep) {
        const sp = d.v.length();
        if (sp < 0.25 && d.support) { d.still += dt; if (d.still > 0.6) { d.sleep = true; d.v.set(0, 0, 0); } }
        else d.still = 0;
      }
      const fade = Math.min(1, (d.max - d.life) / 0.8);
      _s.copy(d.size).multiplyScalar(fade);
      _m.compose(d.p, d.q, _s);
      this.mesh.setMatrixAt(d.slot, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  // 较大碎块之间的球-球碰撞（让坍塌下来的块能堆起来，而不是重叠在一起）
  _collidePairs() {
    const big = this._big || (this._big = []);
    big.length = 0;
    let maxR = 0;
    for (const d of this.list) if (d.r >= 0.07) { big.push(d); if (d.r > maxR) maxR = d.r; }
    big.sort((a, b) => a.p.x - b.p.x); // 按 x 排序扫描，避免 O(n²)
    for (let i = 0; i < big.length; i++) {
      const a = big[i];
      for (let j = i + 1; j < big.length; j++) {
        const b = big[j];
        if (b.p.x - a.p.x > a.r + maxR) break;
        if (a.sleep && b.sleep) continue;
        const dx = b.p.x - a.p.x, dy = b.p.y - a.p.y, dz = b.p.z - a.p.z;
        const rs = a.r + b.r;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= rs * rs || d2 < 1e-10) continue;
        const dist = Math.sqrt(d2);
        const nx = dx / dist, ny = dy / dist, nz = dz / dist;
        const ia = a.sleep ? 0 : 1, ib = b.sleep ? 0 : 1, sum = ia + ib;
        const ov = rs - dist;
        a.p.x -= nx * ov * ia / sum; a.p.y -= ny * ov * ia / sum; a.p.z -= nz * ov * ia / sum;
        b.p.x += nx * ov * ib / sum; b.p.y += ny * ov * ib / sum; b.p.z += nz * ov * ib / sum;
        const vn = (b.v.x - a.v.x) * nx + (b.v.y - a.v.y) * ny + (b.v.z - a.v.z) * nz;
        if (vn < 0) {
          const J = -1.15 * vn / sum;
          a.v.x -= nx * J * ia; a.v.y -= ny * J * ia; a.v.z -= nz * J * ia;
          b.v.x += nx * J * ib; b.v.y += ny * J * ib; b.v.z += nz * J * ib;
        }
        if (ny > 0.55) b.support = true;
        if (ny < -0.55) a.support = true;
      }
    }
  }

  _step(d, h, g) {
    d.v.y -= g * h;
    d.p.addScaledVector(d.v, h);
    d.support = false;
    // 地形（SDF：数值约等于到表面的距离，正 = 实心）
    const T = this.world.terrain;
    const sd = T.sample(d.p.x, d.p.y, d.p.z);
    const pen = sd + d.rg;
    if (pen > 0) {
      T.normal(d.p.x, d.p.y, d.p.z, _tn);
      d.p.addScaledVector(_tn, pen);
      let vn = d.v.dot(_tn);
      if (vn < 0) { d.v.addScaledVector(_tn, -(1 + d.bounce) * vn); vn = d.v.dot(_tn); }
      if (vn < 0.6) d.v.addScaledVector(_tn, -vn);
      const f = Math.max(0, 1 - d.friction * 10 * h);
      const vn2 = d.v.dot(_tn);
      d.v.addScaledVector(_tn, -vn2).multiplyScalar(f).addScaledVector(_tn, vn2);
      d.w.multiplyScalar(Math.max(0, 1 - 8 * h));
      if (_tn.y > 0.45) d.support = true;
    }
    // 场景碰撞（球近似）
    const r = d.r;
    const list = this.world.queryBox(d.p.x - r, d.p.y - r, d.p.z - r, d.p.x + r, d.p.y + r, d.p.z + r, this._q);
    for (const c of list) {
      const cx = Math.max(c.min[0], Math.min(d.p.x, c.max[0]));
      const cy = Math.max(c.min[1], Math.min(d.p.y, c.max[1]));
      const cz = Math.max(c.min[2], Math.min(d.p.z, c.max[2]));
      let nx = d.p.x - cx, ny = d.p.y - cy, nz = d.p.z - cz;
      let dist = Math.hypot(nx, ny, nz);
      if (dist >= r) continue;
      if (dist < 1e-6) { // 中心在盒内：向上推出
        nx = 0; ny = 1; nz = 0; dist = 0;
        d.p.y = c.max[1] + r;
      } else {
        nx /= dist; ny /= dist; nz /= dist;
        d.p.x += nx * (r - dist); d.p.y += ny * (r - dist); d.p.z += nz * (r - dist);
      }
      const vn = d.v.x * nx + d.v.y * ny + d.v.z * nz;
      if (vn < 0) {
        d.v.x -= (1 + d.bounce) * vn * nx; d.v.y -= (1 + d.bounce) * vn * ny; d.v.z -= (1 + d.bounce) * vn * nz;
        const f = Math.max(0, 1 - d.friction * 6 * h);
        d.v.x *= f; d.v.z *= f;
      }
      if (ny > 0.6) d.support = true;
    }
    // 落地且速度较低时逐渐放平（保留朝向），避免以尖角立在地上
    if (d.support && d.v.lengthSq() < 2.25) {
      _e.setFromQuaternion(d.q, 'YXZ');
      _qd.setFromAxisAngle(_Y, _e.y);
      d.q.slerp(_qd, Math.min(1, 7 * h));
      d.w.multiplyScalar(Math.max(0, 1 - 10 * h));
      d.rg += (Math.max(0.01, d.size.y / 2) - d.rg) * Math.min(1, 7 * h);
    }
    // 旋转
    const wl = d.w.length();
    if (wl > 1e-4) {
      _qd.setFromAxisAngle(_p.copy(d.w).divideScalar(wl), wl * h);
      d.q.premultiply(_qd);
    }
  }

  wakeNear(center, radius) {
    for (const d of this.list) if (d.sleep && d.p.distanceTo(center) < radius) { d.sleep = false; d.still = 0; }
  }
}

// ———————————————————— 弹痕贴花 ————————————————————
function scorchTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(10,8,6,0.95)');
  grd.addColorStop(0.45, 'rgba(25,20,16,0.75)');
  grd.addColorStop(1, 'rgba(30,25,20,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 40; i++) { // 放射状裂纹
    const a = Math.random() * Math.PI * 2, l = 20 + Math.random() * 40;
    g.strokeStyle = 'rgba(10,8,6,0.35)'; g.lineWidth = 1 + Math.random() * 2;
    g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * l, 64 + Math.sin(a) * l); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ———————————————————— 总控 ————————————————————
export class Effects {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    const cap = 5000;
    this.add = new ParticleSystem(scene, cap, true);   // 火焰、火花、闪光
    this.norm = new ParticleSystem(scene, cap, false); // 烟尘、碎屑
    this.debris = new DebrisSystem(scene, world, 1400);

    // 贴花环形缓冲
    this.decals = [];
    this.decalIdx = 0;
    const dmat = new THREE.MeshBasicMaterial({
      map: scorchTexture(), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    const dgeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 80; i++) {
      const m = new THREE.Mesh(dgeo, dmat);
      m.visible = false;
      m.renderOrder = 1;
      scene.add(m);
      this.decals.push(m);
    }

    // 固定数量的点光源池（避免动态增删光源导致着色器重编译卡顿）
    this.lights = [];
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffa050, 0, 16, 2);
      l.position.set(0, -50, 0);
      scene.add(l);
      this.lights.push({ l, t: 0, max: 0.2, peak: 0 });
    }
    this.lightIdx = 0;
  }

  setScale(px) { this.add.mat.uniforms.uScale.value = px; this.norm.mat.uniforms.uScale.value = px; }

  flashLight(pos, peak, dur, color = 0xffa050) {
    const L = this.lights[this.lightIdx++ % this.lights.length];
    L.l.position.copy(pos);
    L.l.color.set(color);
    L.peak = peak; L.max = dur; L.t = 0;
    L.l.intensity = peak;
  }

  decal(point, normal, size) {
    const m = this.decals[this.decalIdx++ % this.decals.length];
    const n = new THREE.Vector3(normal[0], normal[1], normal[2]);
    m.position.copy(point).addScaledVector(n, 0.012);
    m.lookAt(_p.copy(m.position).add(n));
    m.rotateZ(Math.random() * Math.PI * 2);
    m.scale.setScalar(size);
    m.visible = true;
  }

  // 材质相关的碎屑喷溅
  materialBurst(matKey, point, normal, strength = 1) {
    const M = MATERIALS[matKey] || MATERIALS.static;
    const n = new THREE.Vector3(normal[0], normal[1], normal[2]);
    const dc = new THREE.Color(M.dust.color);
    for (let i = 0; i < M.dust.count * strength; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().add(n).normalize().multiplyScalar(rand(1, 5));
      this.norm.emit({
        x: point.x, y: point.y, z: point.z, vx: v.x, vy: v.y + 0.5, vz: v.z,
        c0: dc, life: rand(0.8, 1.8), s0: M.dust.size * 0.4, s1: M.dust.size * rand(1.2, 2.2),
        a: 0.55, drag: 2.5, grav: -0.3, fadeIn: 0.08,
      });
    }
    // 小碎屑（粒子级）
    const fc = new THREE.Color(M.debris.color);
    for (let i = 0; i < 10 * strength; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-0.2, 1), rand(-1, 1)).normalize().addScaledVector(n, 1.2).normalize().multiplyScalar(rand(3, 10));
      this.norm.emit({ x: point.x, y: point.y, z: point.z, vx: v.x, vy: v.y, vz: v.z, c0: fc, life: rand(0.5, 1.2), s0: 0.05, a: 1, grav: 14, drag: 0.5 });
    }
    // 火花
    const sc0 = new THREE.Color(3, 2.2, 1.2), sc1 = new THREE.Color(1.2, 0.35, 0.05);
    for (let i = 0; i < (M.sparks || 0) * strength; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().addScaledVector(n, 0.8).normalize().multiplyScalar(rand(6, 18));
      this.add.emit({ x: point.x, y: point.y, z: point.z, vx: v.x, vy: v.y, vz: v.z, c0: sc0, c1: sc1, life: rand(0.25, 0.6), s0: 0.06, s1: 0.02, a: 1, grav: 12, drag: 1 });
    }
  }

  // 物理碎块
  chunks(matKey, center, from, count, sizeMul = 1, tier = 'medium', box = null) {
    const M = MATERIALS[matKey] || MATERIALS.static;
    const Dc = M.debris;
    const life = tier === 'large' ? CFG.debris.largeLife : tier === 'small' ? CFG.debris.smallLife : CFG.debris.mediumLife;
    for (let i = 0; i < count; i++) {
      const s = rand(Dc.size[0], Dc.size[1]) * sizeMul;
      let size;
      if (Dc.shape === 'splinter') size = new THREE.Vector3(s * 0.18, s * 0.18, s * rand(1, 1.8));
      else if (Dc.shape === 'shard') size = new THREE.Vector3(s, s * 0.06, s * rand(0.5, 1));
      else if (Dc.shape === 'plate') size = new THREE.Vector3(s, s * 0.25, s * rand(0.7, 1.2));
      else size = new THREE.Vector3(s * rand(0.7, 1.2), s * rand(0.6, 1), s * rand(0.7, 1.2));
      const pos = center.clone();
      if (box) pos.add(new THREE.Vector3(rand(-0.5, 0.5) * box[0], rand(-0.5, 0.5) * box[1], rand(-0.5, 0.5) * box[2]));
      const dir = pos.clone().sub(from);
      const dist = dir.length();
      dir.normalize();
      const k = Math.max(0.25, 1 - dist / (CFG.explosion.radius * 1.5));
      const vel = dir.multiplyScalar(Dc.speed * k * rand(0.5, 1.3)).add(new THREE.Vector3(rand(-1.5, 1.5), rand(0.5, 3), rand(-1.5, 1.5)));
      _col.set(Dc.color).multiplyScalar(rand(0.8, 1.1));
      this.debris.spawn({ pos, vel, size, color: _col.getHex(), bounce: Dc.bounce, friction: Dc.friction, tier, life: life * rand(0.8, 1.2), spin: Dc.shape === 'shard' ? 18 : 10 });
    }
  }

  // s：效果倍率。机炮为 1（全游戏最大），常规枪械 < 0.5
  explosionVisual(point, normal, s = 1) {
    const n = new THREE.Vector3(normal[0], normal[1], normal[2]);
    const c = point.clone().addScaledVector(n, 0.15 * s);
    const z = Math.pow(s, 0.8);
    const N = (k) => Math.max(1, Math.round(k * s));
    // 核心闪光
    this.add.emit({ x: c.x, y: c.y, z: c.z, c0: new THREE.Color(4, 3.4, 2.4), life: 0.09 * (0.6 + 0.4 * s), s0: 3.2 * z, s1: 4.2 * z, a: 1 });
    // 火球
    for (let i = 0; i < N(16); i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().addScaledVector(n, 0.7).multiplyScalar(rand(1.5, 5) * z);
      this.add.emit({
        x: c.x, y: c.y, z: c.z, vx: v.x, vy: v.y, vz: v.z,
        c0: new THREE.Color(3, 1.9, 0.7), c1: new THREE.Color(0.7, 0.15, 0.02),
        life: rand(0.2, 0.42) * (0.6 + 0.4 * s), s0: rand(0.7, 1.1) * z, s1: rand(1.4, 2.2) * z, a: 0.9, drag: 5, grav: -2,
      });
    }
    // 烟
    for (let i = 0; i < N(12); i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).normalize().addScaledVector(n, 0.6).multiplyScalar(rand(0.8, 2.6) * z);
      const g = rand(0.18, 0.3);
      this.norm.emit({
        x: c.x, y: c.y, z: c.z, vx: v.x, vy: v.y, vz: v.z,
        c0: new THREE.Color(g * 0.9, g * 0.85, g * 0.8), c1: new THREE.Color(0.42, 0.41, 0.4),
        life: rand(1.6, 2.8) * (0.5 + 0.5 * s), s0: rand(0.8, 1.2) * z, s1: rand(2.6, 3.8) * z, a: 0.6, drag: 1.6, grav: -0.7, fadeIn: 0.06,
      });
    }
    // 火花
    const sc0 = new THREE.Color(3, 2.4, 1.3), sc1 = new THREE.Color(1.4, 0.4, 0.05);
    for (let i = 0; i < Math.max(3, N(22)); i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().addScaledVector(n, 0.9).normalize().multiplyScalar(rand(8, 22) * (0.5 + 0.5 * s));
      this.add.emit({ x: c.x, y: c.y, z: c.z, vx: v.x, vy: v.y, vz: v.z, c0: sc0, c1: sc1, life: rand(0.3, 0.7), s0: 0.08, s1: 0.03, a: 1, grav: 12, drag: 0.8 });
    }
    this.flashLight(c, 90 * s, 0.18 * (0.5 + 0.5 * s));
  }

  // 命中人形靶：填充物/布料碎屑（不做血浆）；打在插板上则是火花
  bodyHit(point, normal, color, armor, s = 1) {
    const n = new THREE.Vector3(normal[0], normal[1], normal[2]);
    if (armor) {
      const sc0 = new THREE.Color(2.6, 2.6, 3), sc1 = new THREE.Color(0.6, 0.7, 1.2);
      for (let i = 0; i < 10 * s; i++) {
        const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().addScaledVector(n, 1).normalize().multiplyScalar(rand(4, 12));
        this.add.emit({ x: point.x, y: point.y, z: point.z, vx: v.x, vy: v.y, vz: v.z, c0: sc0, c1: sc1, life: rand(0.15, 0.35), s0: 0.05, s1: 0.02, a: 1, grav: 10, drag: 1 });
      }
    }
    const c = new THREE.Color(color);
    for (let i = 0; i < 7 * s; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().addScaledVector(n, 1.1).normalize().multiplyScalar(rand(1, 4));
      this.norm.emit({ x: point.x, y: point.y, z: point.z, vx: v.x, vy: v.y, vz: v.z, c0: i % 2 ? c : new THREE.Color(0xd8d2c4), life: rand(0.4, 0.9), s0: 0.06, s1: 0.03, a: 1, grav: 9, drag: 1 });
    }
    this.norm.emit({ x: point.x, y: point.y, z: point.z, vx: n.x, vy: n.y + 0.3, vz: n.z, c0: new THREE.Color(0xcfc8b8), life: 0.6, s0: 0.15, s1: 0.5, a: 0.45, drag: 3, fadeIn: 0.04 });
  }

  muzzleLight(pos, k = 1) { this.flashLight(pos, 35 * k, 0.05, 0xffc070); }

  update(dt) {
    this.add.update(dt, this.world.terrain);
    this.norm.update(dt, this.world.terrain);
    this.debris.update(dt);
    for (const L of this.lights) {
      if (L.l.intensity <= 0) continue;
      L.t += dt;
      const k = Math.max(0, 1 - L.t / L.max);
      L.l.intensity = L.peak * k * k;
      if (k <= 0) { L.l.intensity = 0; L.l.position.y = -50; }
    }
  }

  stats() {
    return { particles: this.add.n + this.norm.n, debris: this.debris.list.length };
  }
}
