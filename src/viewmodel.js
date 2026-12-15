// 第一人称 HC-30 重型机炮（精细化低多边形模型）+ 双手 + 关键帧换弹动画。
// 独立场景渲染，不会穿进墙里。换弹：卸弹匣 → 旧弹匣掉落到世界 → 取新弹匣 → 插入 → 拍底 →（空仓时）拉机柄。
import * as THREE from 'three';
import { CFG } from './config.js';

const rand = (a, b) => a + Math.random() * (b - a);

// 带倒角的方块（让硬表面边缘有高光，比纯 Box 精致）
function bevelBox(w, h, d, b = 0.005) {
  b = Math.min(b, w / 3, h / 3, d / 3);
  const s = new THREE.Shape();
  const hw = w / 2 - b, hh = h / 2 - b;
  s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, hh); s.lineTo(-hw, hh); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.0005, d - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, steps: 1 });
  g.center();
  return g;
}

// —— 简单关键帧轨道（smoothstep 插值）——
class Track {
  constructor(keys) { this.k = keys; }
  at(f) {
    const k = this.k;
    if (f <= k[0][0]) return k[0][1];
    const last = k[k.length - 1];
    if (f >= last[0]) return last[1];
    let i = 0;
    while (i < k.length - 2 && f >= k[i + 1][0]) i++;
    const [f0, a] = k[i], [f1, b] = k[i + 1];
    let t = (f - f0) / Math.max(1e-6, f1 - f0);
    t = t * t * (3 - 2 * t);
    const out = this._o || (this._o = new Array(a.length));
    for (let j = 0; j < a.length; j++) out[j] = a[j] + (b[j] - a[j]) * t;
    return out;
  }
}

// 枪体坐标系中的关键位置
const H0 = [-0.012, -0.125, -0.38];         // 左手在前握把
const MAG0 = [0, -0.075, -0.03];            // 弹匣顶部挂点
const MAG_HAND = [-0.055, -0.13, 0.0];      // 手握弹匣时相对弹匣挂点的偏移
const CH = [-0.09, 0.045, -0.14];           // 拉机柄
const CHB = [-0.09, 0.045, -0.03];

// 完整（空仓）换弹的关键帧，时间为 0..1 的比例
const FULL = {
  // 换弹时把枪抬高、侧转，让弹匣井进入画面
  gunRot: [[0, [0, 0, 0]], [0.12, [0.18, 0.22, -0.5]], [0.64, [0.18, 0.22, -0.5]], [0.7, [0.25, 0.22, -0.47]], [0.74, [0.16, 0.22, -0.5]],
    [0.8, [0.12, -0.35, -0.28]], [0.92, [0.12, -0.35, -0.28]], [1, [0, 0, 0]]],
  gunPos: [[0, [0, 0, 0]], [0.12, [-0.12, 0.17, -0.1]], [0.7, [-0.12, 0.17, -0.1]], [0.72, [-0.12, 0.195, -0.1]], [0.75, [-0.12, 0.17, -0.1]],
    [0.8, [0.03, -0.02, 0.02]], [0.92, [0.03, -0.02, 0.02]], [1, [0, 0, 0]]],
  magOff: [[0, [0, 0, 0, 0]], [0.2, [0, 0, 0, 0]], [0.24, [0, -0.03, 0, 0]], [0.32, [-0.02, -0.3, 0.03, 0.2]],
    [0.45, [-0.2, -0.42, 0.12, 0.4]], [0.56, [-0.05, -0.15, 0.02, -0.25]], [0.645, [0, 0, 0, 0]], [1, [0, 0, 0, 0]]],
  handW: [[0, [0]], [0.08, [0]], [0.18, [1]], [0.69, [1]], [0.72, [0]], [1, [0]]],
  hand: [[0, H0], [0.08, H0], [0.2, [-0.055, -0.2, -0.03]], [0.69, [-0.055, -0.2, -0.03]], [0.72, [0, -0.39, -0.03]],
    [0.745, [0, -0.33, -0.03]], [0.8, CH], [0.84, CHB], [0.88, CHB], [0.96, H0], [1, H0]],
  handRot: [[0, [0, 0, 0]], [0.18, [0.3, 0, 0.4]], [0.69, [0.3, 0, 0.4]], [0.74, [-0.4, 0, 0]], [0.8, [0, 0.3, -0.6]],
    [0.88, [0, 0.3, -0.6]], [0.96, [0, 0, 0]], [1, [0, 0, 0]]],
  bolt: [[0, [0]], [0.8, [0]], [0.84, [0.11]], [0.875, [0.11]], [0.89, [0]], [1, [0]]],
  hidden: [0.325, 0.45],
  events: [[0.22, 'magOut'], [0.325, 'magDrop'], [0.64, 'magIn'], [0.725, 'slap'], [0.84, 'boltBack'], [0.885, 'boltFwd']],
};

// 战术换弹（膛内有弹）：去掉拉机柄段，拍底后直接回位
function tactical(full) {
  const CUT = 0.76, SC = 0.85 / CUT;
  const out = {};
  for (const [key, keys] of Object.entries(full)) {
    if (key === 'hidden') { out.hidden = keys.map((f) => f * SC); continue; }
    if (key === 'events') { out.events = keys.filter(([f]) => f <= CUT).map(([f, e]) => [f * SC, e]); continue; }
    const kept = keys.filter(([f]) => f <= CUT).map(([f, v]) => [f * SC, v]);
    kept.push([1, keys[keys.length - 1][1]]);
    out[key] = kept;
  }
  return out;
}

function makeClip(def) {
  const c = { hidden: def.hidden, events: def.events };
  for (const k of ['gunRot', 'gunPos', 'magOff', 'handW', 'hand', 'handRot', 'bolt']) c[k] = new Track(def[k]);
  return c;
}

function starTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 2, 64, 64, 60);
  grd.addColorStop(0, 'rgba(255,250,230,1)');
  grd.addColorStop(0.25, 'rgba(255,200,90,0.9)');
  grd.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = grd;
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, r = i % 2 ? 22 : 62;
    g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
  }
  g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function reticleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,60,40,1)'; g.lineWidth = 6;
  g.beginPath(); g.arc(64, 64, 44, 0, Math.PI * 2); g.stroke();
  g.fillStyle = 'rgba(255,60,40,1)';
  g.beginPath(); g.arc(64, 64, 7, 0, Math.PI * 2); g.fill();
  for (const [x, y, w, h] of [[61, 4, 6, 16], [61, 108, 6, 16], [4, 61, 16, 6], [108, 61, 16, 6]]) g.fillRect(x, y, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class ViewModel {
  constructor(renderer) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
    this.scene.add(new THREE.HemisphereLight(0xe8eeff, 0x50463c, 0.9));
    const key = new THREE.DirectionalLight(0xfff0dd, 2.0);
    key.position.set(1, 2, 1.5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xb8d0ff, 1.2);
    rim.position.set(-1.5, 0.5, -1);
    this.scene.add(rim);
    if (renderer) this._envMap(renderer);
    this.flashLight = new THREE.PointLight(0xffb060, 0, 3, 2);
    this.scene.add(this.flashLight);

    this.root = new THREE.Group();
    this.gun = new THREE.Group();
    this.root.add(this.gun);
    this.scene.add(this.root);
    this._buildGun();

    this.base = new THREE.Vector3(0.2, -0.215, -0.6);
    this.adsPos = new THREE.Vector3(0, -0.155, -0.34);
    this.kick = 0; this.kickV = 0;
    this.kickRot = 0; this.kickRotV = 0;
    this.boltFire = 0;
    this.sway = new THREE.Vector2();
    this.sprintW = 0; this.adsW = 0; this.dashW = 0;
    this.flashT = 0;
    this.heat = 0;
    this.casings = [];
    this.clipFull = makeClip(FULL);
    this.clipTac = makeClip(tactical(FULL));
    this.prevF = -1;
    this.onEvent = null;
    this.shownAmmo = -1;
    this._muzzleWorld = new THREE.Vector3();
  }

  _envMap(renderer) {
    const env = new THREE.Scene();
    const geo = new THREE.SphereGeometry(10, 32, 16);
    const cols = [];
    const top = new THREE.Color(0xdfe9f5), mid = new THREE.Color(0x9aa3ad), bot = new THREE.Color(0x4a4036);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 10;
      const c = y > 0 ? mid.clone().lerp(top, y) : mid.clone().lerp(bot, -y);
      cols.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    env.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    const panel = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4, 3.8) });
    for (const [x, y, z] of [[4, 6, 3], [-5, 4, -2], [0, 7, -5]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.5), panel);
      m.position.set(x, y, z); m.lookAt(0, 0, 0);
      env.add(m);
    }
    const pm = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pm.fromScene(env, 0.02).texture;
    this.scene.environmentIntensity = 0.75;
    pm.dispose();
  }

  _buildGun() {
    const M = {
      metal: new THREE.MeshStandardMaterial({ color: 0x30353b, metalness: 0.75, roughness: 0.36 }),
      poly: new THREE.MeshStandardMaterial({ color: 0x1e2125, metalness: 0.05, roughness: 0.72 }),
      panel: new THREE.MeshStandardMaterial({ color: 0x4a525c, metalness: 0.6, roughness: 0.42 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x0c0d0f, metalness: 0.2, roughness: 0.9 }),
      accent: new THREE.MeshStandardMaterial({ color: 0xff8a1e, emissive: 0xff6a00, emissiveIntensity: 0.55, roughness: 0.4 }),
      brass: new THREE.MeshStandardMaterial({ color: 0xc9a24f, metalness: 0.9, roughness: 0.25 }),
      tip: new THREE.MeshStandardMaterial({ color: 0xff7a1a, metalness: 0.3, roughness: 0.4, emissive: 0x401000 }),
      rubber: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.95 }),
      glove: new THREE.MeshStandardMaterial({ color: 0x3b3a33, roughness: 0.9 }),
      knuckle: new THREE.MeshStandardMaterial({ color: 0x2a2a25, roughness: 0.8 }),
      sleeve: new THREE.MeshStandardMaterial({ color: 0x55603f, roughness: 0.95 }),
      cuff: new THREE.MeshStandardMaterial({ color: 0x434c31, roughness: 0.95 }),
    };
    this.barrelMat = new THREE.MeshStandardMaterial({ color: 0x2b2f34, metalness: 0.8, roughness: 0.32, emissive: 0xff3a00, emissiveIntensity: 0 });
    const add = (geo, mat, x, y, z, parent = this.gun, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
      parent.add(m);
      return m;
    };
    const bb = (w, h, d, mat, x, y, z, parent, rx, ry, rz, bev) => add(bevelBox(w, h, d, bev), mat, x, y, z, parent, rx, ry, rz);
    const cylZ = (r, l, mat, x, y, z, seg = 12, parent = this.gun) => add(new THREE.CylinderGeometry(r, r, l, seg), mat, x, y, z, parent, Math.PI / 2);
    const g = this.gun;

    // —— 机匣 ——
    bb(0.12, 0.09, 0.42, M.metal, 0, -0.03, 0.02, g);           // 下机匣
    bb(0.115, 0.07, 0.44, M.panel, 0, 0.045, 0.0, g);           // 上机匣
    for (const sx of [-1, 1]) {
      bb(0.004, 0.016, 0.3, M.accent, sx * 0.059, 0.02, 0.0, g, 0, 0, 0, 0.001); // 橙色饰条
      for (const zz of [-0.15, 0.12]) add(new THREE.CylinderGeometry(0.007, 0.007, 0.006, 6), M.metal, sx * 0.061, -0.03, zz, g, 0, 0, Math.PI / 2); // 螺丝
    }
    // 顶部导轨 + 齿
    bb(0.045, 0.014, 0.36, M.metal, 0, 0.087, -0.02, g, 0, 0, 0, 0.002);
    for (let i = 0; i < 12; i++) bb(0.05, 0.008, 0.012, M.metal, 0, 0.097, -0.18 + i * 0.028, g, 0, 0, 0, 0.001);
    // 抛壳窗 + 枪机 + 拉机柄
    bb(0.004, 0.042, 0.1, M.dark, 0.0585, 0.03, -0.03, g, 0, 0, 0, 0.001);
    this.bolt = bb(0.012, 0.03, 0.09, M.brass, 0.056, 0.03, -0.03, g, 0, 0, 0, 0.002);
    this.bolt.material = M.metal;
    this.boltZ0 = -0.03;
    bb(0.012, 0.03, 0.04, M.panel, 0.064, 0.03, 0.045, g, 0, 0, 0, 0.002);       // 抛壳导板
    this.handle = bb(0.028, 0.02, 0.03, M.accent, -0.07, 0.045, -0.14, g, 0, 0, 0, 0.004);
    this.handleZ0 = -0.14;
    // 全息瞄具
    bb(0.05, 0.028, 0.085, M.poly, 0, 0.108, 0.02, g);
    for (const sx of [-1, 1]) bb(0.008, 0.058, 0.072, M.poly, sx * 0.027, 0.15, 0.02, g, 0, 0, 0, 0.002);
    bb(0.062, 0.01, 0.076, M.poly, 0, 0.183, 0.02, g, 0, 0, 0, 0.002);
    add(new THREE.PlaneGeometry(0.046, 0.052), new THREE.MeshStandardMaterial({ color: 0x9fc8ff, transparent: true, opacity: 0.18, metalness: 0.5, roughness: 0.05 }), 0, 0.153, -0.014, g);
    const ret = add(new THREE.PlaneGeometry(0.016, 0.016), new THREE.MeshBasicMaterial({ map: reticleTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 0, 0.155, -0.012, g);
    ret.renderOrder = 5;
    // 弹药显示屏（机匣后上方，面向玩家）
    this.ammoCanvas = document.createElement('canvas');
    this.ammoCanvas.width = 128; this.ammoCanvas.height = 64;
    this.ammoTex = new THREE.CanvasTexture(this.ammoCanvas);
    this.ammoTex.colorSpace = THREE.SRGBColorSpace;
    bb(0.06, 0.034, 0.012, M.poly, 0, 0.098, 0.2, g, -0.9, 0, 0, 0.003);
    add(new THREE.PlaneGeometry(0.05, 0.025), new THREE.MeshBasicMaterial({ map: this.ammoTex, toneMapped: false }), 0, 0.103, 0.205, g, -0.9);

    // —— 护木 + 枪管 + 制退器 ——
    bb(0.1, 0.1, 0.34, M.poly, 0, 0.01, -0.39, g, 0, 0, 0, 0.008);
    for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) bb(0.004, 0.032, 0.045, M.dark, sx * 0.0505, 0.015, -0.28 - i * 0.065, g, 0, 0, 0, 0.001);
    bb(0.03, 0.012, 0.3, M.metal, 0, 0.065, -0.39, g, 0, 0, 0, 0.002);           // 护木上导轨
    this.barrel = cylZ(0.026, 0.46, this.barrelMat, 0, 0.02, -0.79, 14);
    bb(0.05, 0.045, 0.04, M.metal, 0, 0.035, -0.62, g);                           // 导气箍
    cylZ(0.031, 0.02, M.accent, 0, 0.02, -0.95, 14);
    bb(0.072, 0.066, 0.15, M.metal, 0, 0.02, -1.05, g, 0, 0, 0, 0.008);          // 制退器
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) bb(0.004, 0.034, 0.026, M.dark, sx * 0.0365, 0.02, -1.0 - i * 0.04, g, 0, 0, 0, 0.001);
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.004, 12), M.dark, 0, 0.02, -1.126, g, Math.PI / 2);

    // —— 握把、扳机、枪托、前握把 ——
    bb(0.045, 0.125, 0.065, M.poly, 0, -0.12, 0.135, g, 0.3, 0, 0, 0.008);
    bb(0.012, 0.008, 0.085, M.metal, 0, -0.103, 0.065, g, 0, 0, 0, 0.002);
    bb(0.012, 0.04, 0.008, M.metal, 0, -0.087, 0.024, g, 0, 0, 0, 0.002);
    bb(0.006, 0.026, 0.008, M.accent, 0, -0.086, 0.06, g, 0.2, 0, 0, 0.001);
    cylZ(0.02, 0.15, M.metal, 0, 0.02, 0.3, 12);
    bb(0.06, 0.11, 0.2, M.poly, 0, -0.005, 0.4, g, 0, 0, 0, 0.01);
    bb(0.055, 0.026, 0.12, M.poly, 0, 0.06, 0.39, g, 0, 0, 0, 0.006);
    bb(0.066, 0.13, 0.026, M.rubber, 0, -0.01, 0.51, g, 0, 0, 0, 0.006);
    add(new THREE.CylinderGeometry(0.021, 0.019, 0.1, 10), M.poly, 0, -0.09, -0.38, g);
    // 弹匣井
    bb(0.088, 0.05, 0.135, M.metal, 0, -0.068, -0.03, g);

    // —— 弹匣（可拆）——
    this.mag = new THREE.Group();
    this.mag.position.fromArray(MAG0);
    g.add(this.mag);
    bb(0.07, 0.14, 0.12, M.panel, 0, -0.07, 0, this.mag, 0, 0, 0, 0.006);
    bb(0.07, 0.12, 0.115, M.panel, 0, -0.18, -0.014, this.mag, 0.18, 0, 0, 0.006);
    bb(0.08, 0.02, 0.13, M.poly, 0, -0.245, -0.03, this.mag, 0.18, 0, 0, 0.005);
    for (const sx of [-1, 1]) bb(0.004, 0.18, 0.02, M.accent, sx * 0.0365, -0.11, 0.03, this.mag, 0.08, 0, 0, 0.001);
    for (const sx of [-1, 1]) {
      cylZ(0.016, 0.1, M.brass, sx * 0.017, 0.004, 0.005, 10, this.mag);
      add(new THREE.ConeGeometry(0.014, 0.035, 10), M.tip, sx * 0.017, 0.004, -0.062, this.mag, -Math.PI / 2);
    }

    // —— 右手（握把）——
    const rh = new THREE.Group();
    rh.position.set(0.006, -0.12, 0.14);
    rh.rotation.x = 0.3;
    g.add(rh);
    bb(0.062, 0.095, 0.08, M.glove, 0.012, 0, 0.01, rh, 0, 0, 0, 0.012);
    for (let i = 0; i < 3; i++) bb(0.07, 0.024, 0.03, M.knuckle, 0.0, 0.03 - i * 0.027, -0.04, rh, 0, 0, 0, 0.008);
    bb(0.022, 0.05, 0.022, M.glove, -0.03, 0.05, 0.0, rh, 0, 0, -0.4, 0.008);
    const ra = new THREE.Group();
    ra.position.set(0.02, -0.03, 0.05);
    rh.add(ra);
    ra.lookAt(0.25, -0.45, 0.55);
    bb(0.082, 0.082, 0.42, M.sleeve, 0, 0, 0.23, ra, 0, 0, 0, 0.02);
    bb(0.088, 0.088, 0.05, M.cuff, 0, 0, 0.03, ra, 0, 0, 0, 0.01);

    // —— 左手（可动画）——
    this.lh = new THREE.Group();
    this.lh.position.fromArray(H0);
    g.add(this.lh);
    bb(0.05, 0.085, 0.085, M.glove, -0.012, 0, 0.0, this.lh, 0, 0, 0, 0.012);
    for (let i = 0; i < 3; i++) bb(0.026, 0.024, 0.07, M.knuckle, 0.022, 0.03 - i * 0.027, -0.005, this.lh, 0, 0, 0, 0.008);
    bb(0.02, 0.045, 0.02, M.glove, 0.01, 0.045, 0.03, this.lh, 0.4, 0, 0, 0.007);
    const la = new THREE.Group();
    la.position.set(-0.02, -0.03, 0.04);
    this.lh.add(la);
    la.lookAt(-0.2, -0.32, 0.4);
    bb(0.078, 0.078, 0.46, M.sleeve, 0, 0, 0.25, la, 0, 0, 0, 0.02);
    bb(0.084, 0.084, 0.05, M.cuff, 0, 0, 0.03, la, 0, 0, 0, 0.01);

    // —— 枪口 & 枪口焰 ——
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, 0.02, -1.13);
    g.add(this.muzzle);
    const fmat = new THREE.MeshBasicMaterial({ map: starTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.flash = new THREE.Group();
    this.flash.add(new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), fmat));
    for (let i = 0; i < 2; i++) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.6), fmat);
      side.rotation.x = Math.PI / 2; side.rotation.y = i * Math.PI / 2; side.position.z = -0.22;
      this.flash.add(side);
    }
    // 制退器侧向喷焰
    for (const sx of [-1, 1]) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.1), fmat);
      s.position.set(sx * 0.12, 0, 0.08); s.rotation.x = Math.PI / 2;
      this.flash.add(s);
    }
    this.flash.visible = false;
    this.muzzle.add(this.flash);

    this.casingGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.09, 8);
    this.casingMat = M.brass;
  }

  _drawAmmo(n, reloading) {
    const g = this.ammoCanvas.getContext('2d');
    g.fillStyle = '#0a0f0c'; g.fillRect(0, 0, 128, 64);
    g.fillStyle = reloading ? '#ffb347' : n <= 6 ? '#ff5a3a' : '#7dffb0';
    g.font = 'bold 46px Consolas, monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(reloading ? '--' : String(n).padStart(2, '0'), 64, 34);
    this.ammoTex.needsUpdate = true;
  }

  onFire() {
    const W = CFG.weapon;
    const ads = this.adsW;
    this.kickV += W.kickBack * 45 * (1 - ads * 0.4);
    this.kickRotV += W.kickRot * 45 * (1 - ads * 0.5);
    this.boltFire = 1;
    this.flashT = 0.045;
    this.flash.visible = true;
    this.flash.rotation.z = Math.random() * Math.PI;
    this.flash.scale.setScalar(rand(0.8, 1.25));
    this.heat = Math.min(1, this.heat + 0.035);
    let c = this.casings.find((k) => !k.mesh.visible);
    if (!c && this.casings.length < 12) {
      c = { mesh: new THREE.Mesh(this.casingGeo, this.casingMat), v: new THREE.Vector3(), w: 0, t: 0 };
      this.scene.add(c.mesh);
      this.casings.push(c);
    }
    if (c) {
      this.gun.updateWorldMatrix(true, false);
      c.mesh.position.set(0.07, 0.035, -0.03).applyMatrix4(this.gun.matrixWorld);
      c.v.set(rand(1.2, 1.8), rand(0.9, 1.4), rand(0.1, 0.4));
      c.w = rand(15, 30); c.t = 0;
      c.mesh.visible = true;
    }
  }

  muzzleScreenOffset(worldCam, out) {
    this.muzzle.getWorldPosition(this._muzzleWorld);
    const ndc = this._muzzleWorld.project(this.camera);
    out.set(ndc.x, ndc.y, 0.5).unproject(worldCam).sub(worldCam.position).normalize();
    return out;
  }

  update(dt, s) {
    // s: { speed, grounded, sprint, ads, reloadF (0..1|-1), reloadEmpty, dash, mouseDX, mouseDY, bobPhase, firing, landDip, ammo }
    const reloading = s.reloadF >= 0;
    const k = (w, target, rate) => w + (target - w) * Math.min(1, rate * dt);
    this.sprintW = k(this.sprintW, s.sprint && !s.firing && !reloading ? 1 : 0, 9);
    this.adsW = k(this.adsW, s.ads && !reloading ? 1 : 0, 14);
    this.dashW = k(this.dashW, s.dash ? 1 : 0, 25);

    this.kickV += (-this.kick * 220 - this.kickV * 22) * dt;
    this.kick += this.kickV * dt;
    this.kickRotV += (-this.kickRot * 200 - this.kickRotV * 20) * dt;
    this.kickRot += this.kickRotV * dt;
    this.boltFire = Math.max(0, this.boltFire - dt * 18);

    const sw = 1 - this.adsW * 0.8;
    this.sway.x = k(this.sway.x, -s.mouseDX * 0.0009 * sw, 10);
    this.sway.y = k(this.sway.y, s.mouseDY * 0.0009 * sw, 10);

    const bobAmt = s.grounded ? Math.min(1, s.speed / 8) * (1 - this.adsW * 0.85) : 0;
    const bx = Math.cos(s.bobPhase) * 0.012 * bobAmt * (1 + this.sprintW);
    const by = -Math.abs(Math.sin(s.bobPhase)) * 0.014 * bobAmt * (1 + this.sprintW);

    const p = new THREE.Vector3().lerpVectors(this.base, this.adsPos, this.adsW);
    p.x += bx + this.sway.x + this.sprintW * 0.04;
    p.y += by + this.sway.y - this.sprintW * 0.06 - s.landDip * 0.04 - this.dashW * 0.05;
    p.z += this.kick + this.dashW * 0.08;
    this.root.position.copy(p);
    this.root.rotation.set(
      this.kickRot + this.sway.y * 2 - this.sprintW * 0.25,
      this.sway.x * 2 + this.sprintW * 0.7,
      this.sprintW * 0.35 - this.sway.x * 1.5,
    );

    // —— 换弹关键帧 ——
    const clip = s.reloadEmpty ? this.clipFull : this.clipTac;
    const f = reloading ? Math.min(1, s.reloadF) : 1;
    if (reloading) {
      if (f < this.prevF) this.prevF = -1;
      for (const [ef, name] of clip.events) {
        if (this.prevF < ef && f >= ef) this._event(name);
      }
      this.prevF = f;
    } else this.prevF = -1;
    const C = reloading ? clip : this.clipFull;
    const ff = reloading ? f : 1;
    const gr = C.gunRot.at(ff), gp = C.gunPos.at(ff);
    this.gun.position.set(gp[0], gp[1], gp[2]);
    this.gun.rotation.set(gr[0], gr[1], gr[2]);
    const mo = C.magOff.at(ff);
    this.mag.position.set(MAG0[0] + mo[0], MAG0[1] + mo[1], MAG0[2] + mo[2]);
    this.mag.rotation.x = mo[3];
    this.mag.visible = !(reloading && ff > C.hidden[0] && ff < C.hidden[1]);
    const hw = C.handW.at(ff)[0], hp = C.hand.at(ff), hr = C.handRot.at(ff);
    this.lh.position.set(
      hp[0] + (this.mag.position.x + MAG_HAND[0] - hp[0]) * hw,
      hp[1] + (this.mag.position.y + MAG_HAND[1] - hp[1]) * hw,
      hp[2] + (this.mag.position.z + MAG_HAND[2] - hp[2]) * hw,
    );
    this.lh.rotation.set(hr[0], hr[1], hr[2]);
    const bolt = C.bolt.at(ff)[0];
    this.bolt.position.z = this.boltZ0 + Math.max(bolt, this.boltFire * 0.05);
    this.handle.position.z = this.handleZ0 + bolt;

    const ammoKey = reloading ? -2 : s.ammo;
    if (ammoKey !== this.shownAmmo) { this.shownAmmo = ammoKey; this._drawAmmo(s.ammo, reloading); }

    this.flashT -= dt;
    if (this.flashT <= 0) this.flash.visible = false;
    this.muzzle.getWorldPosition(this.flashLight.position);
    this.flashLight.intensity = this.flashT > 0 ? 6 : 0;

    this.heat = Math.max(0, this.heat - dt * 0.18);
    this.barrelMat.emissiveIntensity = Math.max(0, this.heat - 0.25) * 2.5;

    for (const c of this.casings) {
      if (!c.mesh.visible) continue;
      c.t += dt;
      c.v.y -= 6 * dt;
      c.mesh.position.addScaledVector(c.v, dt);
      c.mesh.rotation.x += c.w * dt;
      c.mesh.rotation.z += c.w * 0.5 * dt;
      if (c.t > 0.6) c.mesh.visible = false;
    }
  }

  _event(name) {
    let data = null;
    if (name === 'magDrop') {
      this.root.updateWorldMatrix(true, true);
      data = this.mag.getWorldPosition(new THREE.Vector3());
    }
    if (this.onEvent) this.onEvent(name, data);
  }
}
