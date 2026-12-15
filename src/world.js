// 灰盒测试场景（第二阶段）：可挖掘地形 + 全部可破坏的结构（墙、门框、门、窗、屋顶、台阶、箱子……）。
// 结构由小块组成；所有块之间按接触关系连成一张全局图，只要还能连到"有地形支撑的块"就不会掉，
// 否则整体脱落（地基被挖空、承重墙被打断都会触发坍塌）。
import * as THREE from 'three';
import { SpatialGrid, rayAABB, distPointAABB } from './collision.js';
import { MATERIALS, materialHP } from './materials.js';
import { CFG } from './config.js';
import { Terrain } from './terrain.js';

function makeLabel(text) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(20,24,30,0.72)';
  g.beginPath(); g.roundRect(8, 16, 496, 96, 18); g.fill();
  g.fillStyle = '#ffd27a';
  g.font = 'bold 54px "Microsoft YaHei", "PingFang SC", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 66);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true }));
  s.scale.set(2.6, 0.65, 1);
  return s;
}

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const SCORCH = new THREE.Color(0x2b2724);

class BrickStructure {
  constructor(world, o) {
    this.world = world;
    this.mat = o.mat;
    this.name = o.name || o.mat;
    const M = MATERIALS[o.mat];
    const [nx, ny, nz] = o.n;
    const [sx, sy, sz] = o.size;
    this.bricks = [];
    const mask = o.mask || (() => true);
    const list = [];
    for (let iy = 0; iy < ny; iy++) for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      if (mask(ix, iy, iz)) list.push([ix, iy, iz]);
    }
    const gap = o.gap ?? 0.02;
    const geo = new THREE.BoxGeometry(Math.max(0.005, sx - gap), Math.max(0.005, sy - gap), Math.max(0.005, sz - gap));
    const transparent = (M.opacity ?? 1) < 1;
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, metalness: M.metalness ?? 0, roughness: M.roughness ?? 0.9,
      transparent, opacity: M.opacity ?? 1, depthWrite: !transparent,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, list.length);
    this.mesh.castShadow = !transparent;
    this.mesh.receiveShadow = true;
    const base = new THREE.Color(o.color ?? M.color);
    const hp = materialHP(o.mat) * (o.hpMul ?? 1);
    list.forEach(([ix, iy, iz], i) => {
      const cx = o.origin[0] + (ix + 0.5) * sx;
      const cy = o.origin[1] + (iy + 0.5) * sy;
      const cz = o.origin[2] + (iz + 0.5) * sz;
      const v = 0.88 + Math.random() * 0.17;
      const b = {
        struct: this, i, ix, iy, iz, hp, maxHp: hp, alive: true,
        center: new THREE.Vector3(cx, cy, cz), size: [sx, sy, sz],
        color: base.clone().multiplyScalar(v), adj: [], ground: false,
        tilt: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
      };
      b.col = {
        min: [cx - sx / 2, cy - sy / 2, cz - sz / 2], max: [cx + sx / 2, cy + sy / 2, cz + sz / 2],
        kind: 'brick', mat: o.mat, brick: b,
      };
      this.bricks.push(b);
      _m4.makeTranslation(cx, cy, cz);
      this.mesh.setMatrixAt(i, _m4);
      this.mesh.setColorAt(i, b.color);
      world.addCollider(b.col);
      world.allBricks.push(b);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    world.scene.add(this.mesh);
  }

  destroyBrick(b) {
    if (!b.alive) return;
    b.alive = false;
    this.world.removeCollider(b.col);
    _m4.makeScale(0, 0, 0);
    this.mesh.setMatrixAt(b.i, _m4);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  showDamage(b) {
    const r = Math.min(1, 1 - b.hp / b.maxHp);
    _c.copy(b.color).lerp(SCORCH, r * 0.6);
    this.mesh.setColorAt(b.i, _c);
    this.mesh.instanceColor.needsUpdate = true;
    if (MATERIALS[this.mat].deform) {
      _q.setFromAxisAngle(b.tilt, r * 0.22);
      _s.set(1 - r * 0.08, 1 - r * 0.12, 1 + r * 0.9);
      _m4.compose(b.center, _q, _s);
      this.mesh.setMatrixAt(b.i, _m4);
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.grid = new SpatialGrid(2);
    this.colliders = new Set();
    this.structures = [];
    this.allBricks = [];
    this._q = [];
    this._n = [0, 0, 0];
    this.onBrickDestroyed = null;
    this._stamp = 0;
    this._build();
    this._buildAdjacency();
    const loose = this.updateConnectivity(); // 初始应为 0；若不为 0 说明场景搭建有悬空块
    this.initialLoose = loose.length;
  }

  addCollider(c) { this.colliders.add(c); this.grid.insert(c); }
  removeCollider(c) { this.colliders.delete(c); this.grid.remove(c); }

  // 不可见边界：只挡人物
  addBound(cx, y0, cz, w, h, d) {
    this.addCollider({ min: [cx - w / 2, y0, cz - d / 2], max: [cx + w / 2, y0 + h, cz + d / 2], kind: 'static', mat: 'static', playerOnly: true });
  }

  // 按中心/底面描述一个由小块组成的可破坏方块。bs = 期望的单块尺寸（会微调以整除）。
  box(mat, cx, y0, cz, w, h, d, bs = [0.5, 0.5, 0.5], opts = {}) {
    const n = [Math.max(1, Math.round(w / bs[0])), Math.max(1, Math.round(h / bs[1])), Math.max(1, Math.round(d / bs[2]))];
    const size = [w / n[0], h / n[1], d / n[2]];
    return this.addStructure({ mat, origin: [cx - w / 2, y0, cz - d / 2], n, size, ...opts });
  }

  addStructure(o) {
    const s = new BrickStructure(this, o);
    this.structures.push(s);
    return s;
  }

  label(text, x, y, z) {
    const s = makeLabel(text);
    s.position.set(x, y, z);
    this.scene.add(s);
  }

  _build() {
    const scene = this.scene;
    scene.background = new THREE.Color(0xa7b8c9);
    scene.fog = new THREE.Fog(0xa7b8c9, 45, 150);
    scene.add(new THREE.HemisphereLight(0xe2ebff, 0x4d4337, 1.25));
    const sun = new THREE.DirectionalLight(0xfff0db, 2.7);
    sun.position.set(28, 46, 22);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42; sc.near = 1; sc.far = 150;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    scene.add(sun);

    this.terrain = new Terrain(scene);

    const B = 37;
    this.addBound(0, -20, -B, 2 * B, 60, 1);
    this.addBound(0, -20, B, 2 * B, 60, 1);
    this.addBound(-B, -20, 0, 1, 60, 2 * B);
    this.addBound(B, -20, 0, 1, 60, 2 * B);

    const CON = 0xb5b8bd, WOOD = 0x8a6a4a;
    // 背景墙、侧墙（混凝土砌块）
    this.box('concrete', 0, 0, -20, 44, 4, 0.6, [1.0, 0.5, 0.6], { color: CON });
    this.box('concrete', -18, 0, -2, 0.6, 3.5, 32, [0.6, 0.5, 1.0], { color: CON });

    // L 形掩体墙
    this.box('concrete', -8, 0, 4, 5, 2.2, 0.4, [0.5, 0.55, 0.4], { color: 0xc4c6ca });
    this.box('concrete', -10.3, 0, 6.3, 0.4, 2.2, 4.2, [0.4, 0.55, 0.525], { color: 0xc4c6ca });

    // 台阶 + 平台
    this.box('concrete', -3, 0, 7, 3, 0.3, 1, [0.5, 0.3, 0.5], { color: 0xd0c9b8 });
    this.box('concrete', -3, 0, 6, 3, 0.6, 1, [0.5, 0.3, 0.5], { color: 0xd0c9b8 });
    this.box('concrete', -3, 0, 4, 3, 0.9, 3, [0.5, 0.3, 0.5], { color: 0xd0c9b8 });

    // 木箱
    this.box('wood', 6, 0, 5, 1.2, 1.2, 1.2, [0.4, 0.4, 0.4], { color: 0xb3a27e });
    this.box('wood', 7.4, 0, 5.4, 1.2, 1.2, 1.2, [0.4, 0.4, 0.4], { color: 0xb3a27e });
    this.box('wood', 6.6, 1.2, 5.2, 1.2, 1.2, 1.2, [0.4, 0.4, 0.4], { color: 0xb3a27e });

    // —— 材质靶区（z ≈ -10）——
    const z = -10;
    // 玻璃窗：混凝土窗台 + 木窗框 + 玻璃
    this.box('concrete', -11, 0, z, 2.6, 0.5, 0.4, [0.65, 0.5, 0.4]);
    this.box('wood', -12.15, 0.5, z, 0.3, 2.0, 0.4, [0.3, 0.5, 0.4], { color: WOOD });
    this.box('wood', -9.85, 0.5, z, 0.3, 2.0, 0.4, [0.3, 0.5, 0.4], { color: WOOD });
    this.box('wood', -11, 2.5, z, 2.6, 0.3, 0.4, [0.65, 0.3, 0.4], { color: WOOD });
    this.addStructure({ mat: 'glass', origin: [-12, 0.5, z - 0.03], n: [8, 8, 1], size: [0.25, 0.25, 0.06], gap: 0.006 });
    this.label('玻璃 Glass', -11, 3.4, z);

    // 木板墙（立柱 + 横板）
    this.box('wood', -7.65, 0, z, 0.3, 2.7, 0.3, [0.3, 0.45, 0.3], { color: WOOD });
    this.box('wood', -4.35, 0, z, 0.3, 2.7, 0.3, [0.3, 0.45, 0.3], { color: WOOD });
    this.addStructure({ mat: 'wood', origin: [-7.5, 0, z - 0.06], n: [3, 10, 1], size: [1.0, 0.25, 0.12], gap: 0.03 });
    this.label('木材 Wood', -6, 3.4, z);

    this.addStructure({ mat: 'concrete', origin: [-2.5, 0, z - 0.25], n: [6, 6, 1], size: [0.5, 0.5, 0.5] });
    this.label('混凝土 Concrete', -1, 3.6, z);

    this.addStructure({ mat: 'steel', origin: [2.5, 0, z - 0.075], n: [4, 5, 1], size: [0.5, 0.5, 0.15], gap: 0.01 });
    this.label('钢铁 Steel', 3.5, 3.4, z);

    this.addStructure({
      mat: 'dirt', origin: [6.5, 0, z - 1.5], n: [6, 3, 6], size: [0.5, 0.5, 0.5], gap: 0.0,
      mask: (ix, iy, iz) => ix >= iy && ix < 6 - iy && iz >= iy && iz < 6 - iy,
    });
    this.label('泥土块 Dirt', 8, 2.6, z);

    this.addStructure({
      mat: 'rock', origin: [11, 0, z - 1], n: [4, 3, 4], size: [0.5, 0.5, 0.5], gap: 0.0,
      mask: (ix, iy, iz) => {
        const ex = ix === 0 || ix === 3, ez = iz === 0 || iz === 3;
        if (iy === 2) return !ex && !ez;
        if (iy === 1) return !(ex && ez);
        return true;
      },
    });
    this.label('岩石块 Rock', 12, 2.6, z);

    // —— 短走廊（墙、顶棚、尽头墙全部可破坏）——
    this.box('concrete', 18.55, 0, 2, 0.4, 3, 12, [0.4, 0.5, 1.0], { color: 0xbfc2c7 });
    this.box('concrete', 21.45, 0, 2, 0.4, 3, 12, [0.4, 0.5, 1.0], { color: 0xbfc2c7 });
    this.box('concrete', 20, 3, 2, 3.3, 0.3, 12, [0.55, 0.3, 1.0], { color: 0xa9acb1 });
    this.addStructure({ mat: 'concrete', origin: [18.75, 0, -4], n: [5, 6, 1], size: [0.5, 0.5, 0.5] });
    this.label('走廊 Corridor', 20, 3.9, 8.2);

    this._buildHouse(11, 0);
    this.label('地形区：可挖弹坑 / 隧道', -27, 7.2, 6);
  }

  // 小房子：地板、四面墙、门洞 + 木门框 + 木门、侧窗 + 窗框 + 玻璃、屋顶、桌子
  _buildHouse(cx, cz) {
    const x0 = cx - 3, x1 = cx + 3, zb = cz - 3, zf = cz + 2; // 6m × 5m
    const WALL = 0xd6d2c8, WOOD = 0x7a5536, DOOR = 0x9b6e43;
    const fy = 0.2, top = 3.0;
    this.box('concrete', cx, 0, (zb + zf) / 2, 6, fy, 5, [1.0, 0.2, 1.0], { color: 0xb9b4a8, name: 'floor' });
    // 后墙
    this.box('concrete', cx, fy, zb + 0.15, 6, top - fy, 0.3, [0.5, 0.4, 0.3], { color: WALL });
    // 前墙（门洞：x 10.4..11.6 → 单元 6..8，y 0.2..2.6 → 行 0..5）
    this.addStructure({
      mat: 'concrete', color: WALL, origin: [x0, fy, zf - 0.3], n: [15, 7, 1], size: [0.4, 0.4, 0.3],
      mask: (ix, iy) => !(ix >= 6 && ix <= 8 && iy <= 5),
    });
    const dx0 = x0 + 6 * 0.4, dx1 = x0 + 9 * 0.4, dTop = fy + 6 * 0.4; // 门洞边界
    // 木门框（两根立柱 + 门楣）
    this.box('wood', dx0 + 0.075, fy, zf - 0.15, 0.15, dTop - 0.15 - fy, 0.4, [0.15, 0.45, 0.4], { color: WOOD, name: 'doorframe' });
    this.box('wood', dx1 - 0.075, fy, zf - 0.15, 0.15, dTop - 0.15 - fy, 0.4, [0.15, 0.45, 0.4], { color: WOOD, name: 'doorframe' });
    this.box('wood', (dx0 + dx1) / 2, dTop - 0.15, zf - 0.15, dx1 - dx0, 0.15, 0.4, [0.4, 0.15, 0.4], { color: WOOD, name: 'doorframe' });
    // 木门
    this.box('wood', (dx0 + dx1) / 2, fy, zf - 0.15, dx1 - dx0 - 0.3, dTop - 0.15 - fy, 0.06, [0.3, 0.45, 0.06], { color: DOOR, name: 'door', hpMul: 0.7 });
    // 左墙（带窗洞：z 单元 3..4，行 2..4）
    const sideN = [1, 7, 8], sideS = [0.3, 0.4, (zf - 0.3 - (zb + 0.3)) / 8];
    this.addStructure({
      mat: 'concrete', color: WALL, origin: [x0, fy, zb + 0.3], n: sideN, size: sideS,
      mask: (ix, iy, iz) => !(iz >= 3 && iz <= 4 && iy >= 2 && iy <= 4),
    });
    const wz0 = zb + 0.3 + 3 * sideS[2], wz1 = zb + 0.3 + 5 * sideS[2], wy0 = fy + 0.8, wy1 = fy + 2.0;
    // 窗框（木）+ 玻璃
    this.box('wood', x0 + 0.15, wy0, (wz0 + wz1) / 2, 0.3, 0.1, wz1 - wz0, [0.3, 0.1, 0.55], { color: WOOD, name: 'windowframe' });
    this.box('wood', x0 + 0.15, wy1 - 0.1, (wz0 + wz1) / 2, 0.3, 0.1, wz1 - wz0, [0.3, 0.1, 0.55], { color: WOOD, name: 'windowframe' });
    this.box('wood', x0 + 0.15, wy0 + 0.1, wz0 + 0.05, 0.3, wy1 - wy0 - 0.2, 0.1, [0.3, 0.5, 0.1], { color: WOOD, name: 'windowframe' });
    this.box('wood', x0 + 0.15, wy0 + 0.1, wz1 - 0.05, 0.3, wy1 - wy0 - 0.2, 0.1, [0.3, 0.5, 0.1], { color: WOOD, name: 'windowframe' });
    this.box('glass', x0 + 0.15, wy0 + 0.1, (wz0 + wz1) / 2, 0.06, wy1 - wy0 - 0.2, wz1 - wz0 - 0.2, [0.06, 0.25, 0.225], { gap: 0.006, name: 'window' });
    // 右墙
    this.addStructure({ mat: 'concrete', color: WALL, origin: [x1 - 0.3, fy, zb + 0.3], n: sideN, size: sideS });
    // 屋顶（压在四面墙上）
    this.box('concrete', cx, top, (zb + zf) / 2, 6, 0.25, 5, [1.0, 0.25, 1.0], { color: 0xa9a59b, name: 'roof' });
    // 木桌
    const tx = cx + 1, tz = cz - 1;
    for (const [lx, lz] of [[-0.55, -0.35], [0.55, -0.35], [-0.55, 0.35], [0.55, 0.35]]) {
      this.box('wood', tx + lx, fy, tz + lz, 0.1, 0.7, 0.1, [0.1, 0.35, 0.1], { color: WOOD, name: 'table' });
    }
    this.box('wood', tx, fy + 0.7, tz, 1.3, 0.08, 0.9, [0.433, 0.08, 0.45], { color: 0xa07850, name: 'table' });
    this.label('房屋 House', cx, 3.9, zf + 0.4);
  }

  // 预计算块与块之间的面接触关系（跨结构），以及哪些块贴着地形
  _buildAdjacency() {
    const q = [];
    const e = 0.012;
    for (const b of this.allBricks) {
      const a = b.col;
      const list = this.grid.query(a.min[0] - e, a.min[1] - e, a.min[2] - e, a.max[0] + e, a.max[1] + e, a.max[2] + e, q);
      for (const c of list) {
        if (c === a || c.kind !== 'brick') continue;
        let pos = 0, ok = true;
        for (let k = 0; k < 3; k++) {
          const o = Math.min(a.max[k], c.max[k]) - Math.max(a.min[k], c.min[k]);
          if (o < -e) { ok = false; break; }
          if (o > 0.02) pos++;
        }
        if (ok && pos >= 2) b.adj.push(c.brick);
      }
      const y = a.min[1];
      b.ground = this.terrain.sample(b.center.x, y - 0.06, b.center.z) > -0.08;
    }
  }

  _supported(b) {
    const T = this.terrain, a = b.col;
    const y = a.min[1] - 0.08;
    const ix = (a.max[0] - a.min[0]) * 0.3, iz = (a.max[2] - a.min[2]) * 0.3;
    const cx = b.center.x, cz = b.center.z;
    return T.sample(cx, y, cz) > 0 || T.sample(cx - ix, y, cz - iz) > 0 || T.sample(cx + ix, y, cz - iz) > 0
      || T.sample(cx - ix, y, cz + iz) > 0 || T.sample(cx + ix, y, cz + iz) > 0;
  }

  // 全局连通性：从"有地形支撑的块"出发搜索，找不到支撑的块全部脱落
  updateConnectivity() {
    const s = ++this._stamp;
    const stack = [];
    for (const b of this.allBricks) {
      if (b.alive && b.ground && this._supported(b)) { b._seen = s; stack.push(b); }
    }
    while (stack.length) {
      const b = stack.pop();
      for (const nb of b.adj) if (nb.alive && nb._seen !== s) { nb._seen = s; stack.push(nb); }
    }
    const detached = [];
    for (const b of this.allBricks) if (b.alive && b._seen !== s) { b.struct.destroyBrick(b); detached.push(b); }
    return detached;
  }

  // 射线检测：结构块 + 地形。返回最近命中 { t, point, normal, col|null, mat, terrain? }
  raycast(o, d, maxT) {
    let best = maxT, hit = null;
    const oa = [o.x, o.y, o.z], da = [d.x, d.y, d.z], n = this._n;
    let cands;
    if (maxT < 30) {
      const ex = o.x + d.x * maxT, ey = o.y + d.y * maxT, ez = o.z + d.z * maxT;
      cands = this.grid.query(Math.min(o.x, ex), Math.min(o.y, ey), Math.min(o.z, ez),
        Math.max(o.x, ex), Math.max(o.y, ey), Math.max(o.z, ez), this._q);
    } else cands = this.colliders;
    for (const c of cands) {
      if (c.playerOnly) continue;
      const t = rayAABB(oa, da, best, c, n);
      if (t >= 0 && t <= best) { best = t; hit = { t, col: c, mat: c.mat, normal: [n[0], n[1], n[2]] }; }
    }
    if (hit) hit.point = new THREE.Vector3(o.x + d.x * hit.t, o.y + d.y * hit.t, o.z + d.z * hit.t);
    const th = this.terrain.raycast(o, d, best);
    if (th && th.t < best) return th;
    return hit;
  }

  queryBox(minX, minY, minZ, maxX, maxY, maxZ, out) {
    return this.grid.query(minX, minY, minZ, maxX, maxY, maxZ, out);
  }

  // 爆炸对结构块造成伤害（不含连通性，连通性在挖坑之后统一算）
  applyExplosion(point, directCol) {
    const E = CFG.explosion;
    const r = E.radius;
    const p = [point.x, point.y, point.z];
    const list = this.grid.query(p[0] - r, p[1] - r, p[2] - r, p[0] + r, p[1] + r, p[2] + r, []);
    const destroyed = [];
    let damaged = 0;
    for (const col of list) {
      if (col.kind !== 'brick' || !col.brick.alive) continue;
      const d = distPointAABB(p, col);
      if (d > r) continue;
      const b = col.brick;
      b.hp -= E.damage * Math.pow(1 - d / r, E.falloffPow) + (col === directCol ? E.directHitBonus : 0);
      if (b.hp <= 0) destroyed.push(b);
      else { b.struct.showDamage(b); damaged++; }
    }
    for (const b of destroyed) {
      b.struct.destroyBrick(b);
      if (this.onBrickDestroyed) this.onBrickDestroyed(b, point);
    }
    return { destroyed: destroyed.length, damaged };
  }

  // 子弹对目标砖块及极近邻砖块的冲击破坏（小范围微溅射，远小于 HC-30 爆炸）；返回是否摧毁了任意块
  damageBrick(col, dmg, point, splashR = 0) {
    if (dmg <= 0) return false;
    let anyDestroyed = false;
    const direct = col && col.brick;
    if (direct && direct.alive) {
      direct.hp -= dmg;
      if (direct.hp > 0) direct.struct.showDamage(direct);
      else {
        direct.struct.destroyBrick(direct);
        if (this.onBrickDestroyed) this.onBrickDestroyed(direct, point);
        anyDestroyed = true;
      }
    }
    // 紧邻砖块受小幅冲击震裂（脆性玻璃更易连带碎裂），增强常规枪械拆墙与破窗手感
    if (splashR > 0 && point) {
      const p = [point.x, point.y, point.z];
      const list = this.grid.query(p[0] - splashR, p[1] - splashR, p[2] - splashR, p[0] + splashR, p[1] + splashR, p[2] + splashR, []);
      const broken = [];
      for (const c of list) {
        if (c === col || c.kind !== 'brick' || !c.brick.alive) continue;
        const d = distPointAABB(p, c);
        if (d > splashR) continue;
        const b = c.brick;
        const matFactor = b.struct.mat === 'glass' ? 1.0 : 0.35;
        b.hp -= dmg * matFactor * (1 - d / splashR);
        if (b.hp <= 0) broken.push(b);
        else b.struct.showDamage(b);
      }
      for (const b of broken) {
        b.struct.destroyBrick(b);
        if (this.onBrickDestroyed) this.onBrickDestroyed(b, point);
        anyDestroyed = true;
      }
    }
    return anyDestroyed;
  }

  aliveBrickCount() {
    let n = 0;
    for (const b of this.allBricks) if (b.alive) n++;
    return n;
  }
}
