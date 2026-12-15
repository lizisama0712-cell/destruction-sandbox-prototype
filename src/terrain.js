// 可挖掘地形：体素 SDF（正值 = 实心，数值约等于到表面的距离，单位米）+ Surface Nets 分块网格。
// 支持弹坑、向下挖掘、横向隧道；泥土 / 岩石硬度不同；只重建受影响的分块。
import * as THREE from 'three';
import { CFG } from './config.js';

export const TMAT = { AIR: 0, DIRT: 1, ROCK: 2 };
const MAT_NAME = ['dirt', 'dirt', 'rock'];

// 12 条立方体边（角点编号：bit0=x, bit1=y, bit2=z）
const EDGES = [];
for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) if (!(a & bit)) EDGES.push([a, a | bit]);

const C_TOP = new THREE.Color(0x938c7c);   // 未扰动的地表
const C_HILL = new THREE.Color(0x7f866a);  // 山坡表面
const C_DUG = new THREE.Color(0x7a5a3c);   // 翻开的泥土
const C_ROCK = new THREE.Color(0x7a7871);
const C_SCORCH = new THREE.Color(0x2c2520);

function hash3(x, y, z) {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

export class Terrain {
  constructor(scene) {
    this.scene = scene;
    this.vs = 0.5;                                  // 体素尺寸
    this.min = new THREE.Vector3(-40, -10, -40);    // 区域最小角
    this.NX = 160; this.NY = 32; this.NZ = 160;     // 单元数
    this.SX = this.NX + 1; this.SY = this.NY + 1; this.SZ = this.NZ + 1;
    this.maxY = this.min.y + this.NY * this.vs;
    const n = this.SX * this.SY * this.SZ;
    this.d = new Float32Array(n);
    this.m = new Uint8Array(n);
    this.dug = new Uint8Array(n); // 0 未动；越大越"新翻开/焦黑"
    this.CS = 16;
    this.CX = this.NX / this.CS; this.CY = this.NY / this.CS; this.CZ = this.NZ / this.CS;
    this.chunks = new Map();
    this.dirty = new Set();
    this.removedTotal = 0;
    this.material = this._makeMaterial();
    this._generate();
    for (let cz = 0; cz < this.CZ; cz++) for (let cy = 0; cy < this.CY; cy++) for (let cx = 0; cx < this.CX; cx++) this._mesh(cx, cy, cz);
    this._outerGround();
  }

  idx(i, j, k) { return (k * this.SY + j) * this.SX + i; }

  // —— 地形生成 ——
  hillHeight(x, z) {
    let h = 0;
    const dh = Math.hypot(x + 27, z - 6) / 9;       // 西侧小山（岩芯）
    if (dh < 1) h += 5 * (1 - dh * dh) ** 2 * (1 + 0.08 * Math.sin(x * 1.3) * Math.cos(z * 1.1));
    const db = Math.hypot((x - 12) / 5, (z - 12) / 3); // 出生点右侧土坡
    if (db < 1) h += 1.3 * (1 - db * db) ** 2;
    return h;
  }
  rockTop(x, z) { return -6 + 0.6 * Math.sin(x * 0.31) * Math.cos(z * 0.27) + 0.4 * Math.sin((x + z) * 0.13); }

  _generate() {
    const { vs, min } = this;
    for (let k = 0; k < this.SZ; k++) for (let i = 0; i < this.SX; i++) {
      const x = min.x + i * vs, z = min.z + k * vs;
      const h = this.hillHeight(x, z);
      const hill = Math.hypot(x + 27, z - 6) < 9 ? h : 0;
      const rt = this.rockTop(x, z);
      for (let j = 0; j < this.SY; j++) {
        const y = min.y + j * vs;
        const id = this.idx(i, j, k);
        let dd = h - y;
        if (j === 0) dd = Math.max(dd, 1);              // 基岩底
        if (j === this.SY - 1) dd = Math.min(dd, -1);   // 顶部留空
        this.d[id] = dd;
        this.m[id] = (y < rt || (hill > 1.4 && y < hill - 1.3)) ? TMAT.ROCK : TMAT.DIRT;
      }
    }
  }

  // —— 采样 ——
  sample(x, y, z) {
    const { vs, min } = this;
    const fx = (x - min.x) / vs, fy = (y - min.y) / vs, fz = (z - min.z) / vs;
    if (fx < 0 || fz < 0 || fx > this.NX || fz > this.NZ) return -y; // 区域外：平地
    if (fy <= 0) return 1;
    if (fy >= this.NY) return -1;
    let i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
    if (i >= this.NX) i = this.NX - 1;
    if (j >= this.NY) j = this.NY - 1;
    if (k >= this.NZ) k = this.NZ - 1;
    const tx = fx - i, ty = fy - j, tz = fz - k;
    const d = this.d, SX = this.SX, SXY = this.SX * this.SY;
    const a = (k * this.SY + j) * SX + i;
    const c000 = d[a], c100 = d[a + 1], c010 = d[a + SX], c110 = d[a + SX + 1];
    const b = a + SXY;
    const c001 = d[b], c101 = d[b + 1], c011 = d[b + SX], c111 = d[b + SX + 1];
    const x00 = c000 + (c100 - c000) * tx, x10 = c010 + (c110 - c010) * tx;
    const x01 = c001 + (c101 - c001) * tx, x11 = c011 + (c111 - c011) * tx;
    const y0 = x00 + (x10 - x00) * ty, y1 = x01 + (x11 - x01) * ty;
    return y0 + (y1 - y0) * tz;
  }

  gradient(x, y, z, out) {
    const h = this.vs * 0.5;
    out.set(
      this.sample(x + h, y, z) - this.sample(x - h, y, z),
      this.sample(x, y + h, z) - this.sample(x, y - h, z),
      this.sample(x, y, z + h) - this.sample(x, y, z - h),
    );
    return out;
  }

  // 表面法线（指向空气一侧）
  normal(x, y, z, out) {
    this.gradient(x, y, z, out).negate();
    if (out.lengthSq() < 1e-10) out.set(0, 1, 0);
    return out.normalize();
  }

  matAt(x, y, z) {
    const { vs, min } = this;
    const i = Math.round((x - min.x) / vs), j = Math.round((y - min.y) / vs), k = Math.round((z - min.z) / vs);
    if (i < 0 || k < 0 || i > this.NX || k > this.NZ || j < 0 || j > this.NY) return 'dirt';
    // 取附近最"实"的点的材质
    let best = -1e9, mat = TMAT.DIRT;
    for (let dk = -1; dk <= 1; dk++) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj, kk = k + dk;
      if (ii < 0 || jj < 0 || kk < 0 || ii > this.NX || jj > this.NY || kk > this.NZ) continue;
      const id = this.idx(ii, jj, kk);
      if (this.d[id] > best) { best = this.d[id]; mat = this.m[id]; }
    }
    return MAT_NAME[mat];
  }

  // —— 射线（步进 + 二分）——
  raycast(o, dir, maxT) {
    if (!Number.isFinite(maxT) || maxT <= 0) return null;
    let t = 0;
    let s = this.sample(o.x, o.y, o.z);
    if (!Number.isFinite(s)) return null;
    if (s > 0) return this._hit(o, dir, 0);
    for (let iter = 0; iter < 512 && t < maxT; iter++) {
      const step = Math.min(1.0, Math.max(0.12, -s * 0.5));
      const nt = Math.min(maxT, t + step);
      if (!Number.isFinite(nt) || nt <= t) break;
      s = this.sample(o.x + dir.x * nt, o.y + dir.y * nt, o.z + dir.z * nt);
      if (!Number.isFinite(s)) break;
      if (s > 0) {
        let a = t, b = nt;
        for (let it = 0; it < 7; it++) {
          const mid = (a + b) / 2;
          if (this.sample(o.x + dir.x * mid, o.y + dir.y * mid, o.z + dir.z * mid) > 0) b = mid; else a = mid;
        }
        return this._hit(o, dir, a);
      }
      t = nt;
    }
    return null;
  }

  _hit(o, dir, t) {
    const p = new THREE.Vector3(o.x + dir.x * t, o.y + dir.y * t, o.z + dir.z * t);
    const n = this.normal(p.x, p.y, p.z, new THREE.Vector3());
    return { t, point: p, normal: [n.x, n.y, n.z], col: null, mat: this.matAt(p.x, p.y - 0.1, p.z), terrain: true };
  }

  // —— 挖掘：球形 CSG 相减，岩石半径按硬度缩小 ——
  carve(p, radius) {
    const T = CFG.terrain;
    const { vs, min } = this;
    const R = radius * (1 + (Math.random() - 0.5) * 0.15);
    const reach = R + vs * 2;
    const i0 = Math.max(0, Math.floor((p.x - reach - min.x) / vs)), i1 = Math.min(this.NX, Math.ceil((p.x + reach - min.x) / vs));
    const j0 = Math.max(1, Math.floor((p.y - reach - min.y) / vs)), j1 = Math.min(this.NY - 1, Math.ceil((p.y + reach - min.y) / vs));
    const k0 = Math.max(0, Math.floor((p.z - reach - min.z) / vs)), k1 = Math.min(this.NZ, Math.ceil((p.z + reach - min.z) / vs));
    if (i0 > i1 || j0 > j1 || k0 > k1) return { removed: 0, mat: 'dirt' };
    let removed = 0, rockRemoved = 0;
    const seed = Math.random() * 100;
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = min.x + i * vs, y = min.y + j * vs, z = min.z + k * vs;
      const dist = Math.hypot(x - p.x, y - p.y, z - p.z);
      const id = this.idx(i, j, k);
      const hard = this.m[id] === TMAT.ROCK ? T.rockHardness : 1;
      const re = R * hard * (1 + (hash3(i + seed, j, k) - 0.5) * 2 * T.craterJitter);
      const nd = dist - re;
      if (nd < this.d[id]) {
        if (this.d[id] > 0 && nd <= 0) { removed++; if (this.m[id] === TMAT.ROCK) rockRemoved++; }
        this.d[id] = nd;
      }
      const scorchR = re * 1.35 + 0.35;
      if (dist < scorchR) this.dug[id] = Math.max(this.dug[id], Math.round(255 * Math.min(1, 1.2 * (1 - dist / scorchR))));
    }
    // 标记受影响的分块（含相邻分块的边界）
    const CS = this.CS;
    for (let cz = Math.max(0, Math.floor((k0 - 2) / CS)); cz <= Math.min(this.CZ - 1, Math.floor((k1 + 1) / CS)); cz++)
      for (let cy = Math.max(0, Math.floor((j0 - 2) / CS)); cy <= Math.min(this.CY - 1, Math.floor((j1 + 1) / CS)); cy++)
        for (let cx = Math.max(0, Math.floor((i0 - 2) / CS)); cx <= Math.min(this.CX - 1, Math.floor((i1 + 1) / CS)); cx++)
          this.dirty.add((cz * this.CY + cy) * this.CX + cx);
    this.removedTotal += removed;
    return { removed, mat: rockRemoved > removed / 2 ? 'rock' : 'dirt', volume: removed * vs * vs * vs };
  }

  flush() {
    if (!this.dirty.size) return 0;
    let n = 0;
    for (const key of this.dirty) {
      const cx = key % this.CX, cy = Math.floor(key / this.CX) % this.CY, cz = Math.floor(key / (this.CX * this.CY));
      this._mesh(cx, cy, cz);
      n++;
    }
    this.dirty.clear();
    return n;
  }

  // —— Surface Nets 网格化 ——
  _mesh(cx, cy, cz) {
    const key = (cz * this.CY + cy) * this.CX + cx;
    const CS = this.CS, W = CS + 1;
    const s = [cx * CS, cy * CS, cz * CS];
    const { d, vs, min } = this;
    const vidx = new Int32Array(W * W * W).fill(-1);
    const pos = [], nor = [], col = [], ind = [];
    const cd = new Float32Array(8);
    const n = new THREE.Vector3();
    const c = new THREE.Color();
    // 1) 每个跨越表面的单元生成一个顶点（范围 [s-1, s+CS)）
    for (let lk = 0; lk < W; lk++) {
      const k = s[2] - 1 + lk;
      if (k < 0 || k >= this.NZ) continue;
      for (let lj = 0; lj < W; lj++) {
        const j = s[1] - 1 + lj;
        if (j < 0 || j >= this.NY) continue;
        for (let li = 0; li < W; li++) {
          const i = s[0] - 1 + li;
          if (i < 0 || i >= this.NX) continue;
          let mask = 0, best = -1e9, bestId = 0, dugMax = 0;
          for (let q = 0; q < 8; q++) {
            const id = this.idx(i + (q & 1), j + ((q >> 1) & 1), k + ((q >> 2) & 1));
            const v = d[id];
            cd[q] = v;
            if (v > 0) mask |= 1 << q;
            if (v > best) { best = v; bestId = id; }
            if (this.dug[id] > dugMax) dugMax = this.dug[id];
          }
          if (mask === 0 || mask === 255) continue;
          let ax = 0, ay = 0, az = 0, cnt = 0;
          for (const [a, b] of EDGES) {
            const da = cd[a], db = cd[b];
            if ((da > 0) === (db > 0)) continue;
            const t = da / (da - db);
            ax += (a & 1) + (((b & 1) - (a & 1)) * t);
            ay += ((a >> 1) & 1) + ((((b >> 1) & 1) - ((a >> 1) & 1)) * t);
            az += ((a >> 2) & 1) + ((((b >> 2) & 1) - ((a >> 2) & 1)) * t);
            cnt++;
          }
          const x = min.x + (i + ax / cnt) * vs, y = min.y + (j + ay / cnt) * vs, z = min.z + (k + az / cnt) * vs;
          vidx[(lk * W + lj) * W + li] = pos.length / 3;
          pos.push(x, y, z);
          this.normal(x, y, z, n);
          nor.push(n.x, n.y, n.z);
          // 颜色：材质 + 是否被翻开 + 随机明暗
          const mat = this.m[bestId];
          if (mat === TMAT.ROCK) c.copy(C_ROCK);
          else c.copy(y > 0.35 ? C_HILL : C_TOP).lerp(C_DUG, Math.min(1, dugMax / 120));
          if (dugMax > 0) c.lerp(C_SCORCH, Math.max(0, (dugMax - 170) / 85) * 0.45);
          if (mat === TMAT.DIRT && y < -0.4 && dugMax === 0) c.copy(C_DUG); // 侧面露出的土层
          c.multiplyScalar(0.92 + hash3(i, j, k) * 0.12);
          col.push(c.r, c.g, c.b);
        }
      }
    }
    // 2) 每条跨越表面的网格边生成一个四边形（只处理本分块拥有的边）
    const V = (i, j, k) => vidx[((k - s[2] + 1) * W + (j - s[1] + 1)) * W + (i - s[0] + 1)];
    const quad = (a, b, cc, dd, flip) => {
      if (a < 0 || b < 0 || cc < 0 || dd < 0) return;
      if (flip) ind.push(a, cc, b, a, dd, cc); else ind.push(a, b, cc, a, cc, dd);
    };
    for (let k = s[2]; k < s[2] + CS; k++) for (let j = s[1]; j < s[1] + CS; j++) for (let i = s[0]; i < s[0] + CS; i++) {
      const d0 = d[this.idx(i, j, k)];
      const solid0 = d0 > 0;
      if (j >= 1 && k >= 1 && (d[this.idx(i + 1, j, k)] > 0) !== solid0)
        quad(V(i, j - 1, k - 1), V(i, j, k - 1), V(i, j, k), V(i, j - 1, k), !solid0);
      if (i >= 1 && k >= 1 && (d[this.idx(i, j + 1, k)] > 0) !== solid0)
        quad(V(i - 1, j, k - 1), V(i - 1, j, k), V(i, j, k), V(i, j, k - 1), !solid0);
      if (i >= 1 && j >= 1 && (d[this.idx(i, j, k + 1)] > 0) !== solid0)
        quad(V(i - 1, j - 1, k), V(i, j - 1, k), V(i, j, k), V(i - 1, j, k), !solid0);
    }

    const old = this.chunks.get(key);
    if (old) { this.scene.remove(old); old.geometry.dispose(); this.chunks.delete(key); }
    if (!ind.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(ind, 1) : new THREE.Uint16BufferAttribute(ind, 1));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, this.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.chunks.set(key, mesh);
  }

  // 顶点色 + 世界坐标 1m 网格线（三平面投影），便于判断坑的大小和深度
  _makeMaterial() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0 });
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNorm;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWNorm = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNorm;')
        .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 fw = fract(vWPos);
          vec3 g = smoothstep(0.0, 0.025, min(fw, 1.0 - fw));
          vec3 an = abs(normalize(vWNorm)); an /= (an.x + an.y + an.z);
          float grid = dot(an, vec3(min(g.y, g.z), min(g.x, g.z), min(g.x, g.y)));
          diffuseColor.rgb *= mix(0.84, 1.0, grid);
        }`);
    };
    return mat;
  }

  // 地形区域外的平地（四块，中间留空，避免在坑里看到穿插的地面）
  _outerGround() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x938c7c, roughness: 1 });
    const S = 200, inner = 40;
    const c = inner + S / 2;
    const parts = [[0, -c, 2 * (inner + S), S], [0, c, 2 * (inner + S), S], [-c, 0, S, 2 * inner], [c, 0, S, 2 * inner]];
    for (const [x, z, w, d] of parts) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0, z);
      m.receiveShadow = true;
      this.scene.add(m);
    }
  }

  stats() { return { chunks: this.chunks.size, removedVoxels: this.removedTotal }; }
}
