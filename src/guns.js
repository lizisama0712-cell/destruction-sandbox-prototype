// 武器定义 + 第一人称枪模（低多边形，但保留各型号最有辨识度的特征）。
// 坐标约定（枪体坐标）：x 向右，y 向上，-z 指向枪口；原点大致在弹匣井上方。
// 每个构建函数返回一个 rig：枪体 Group + 动画/挂点信息（弹匣、枪机、拉机柄、枪口、瞄准线、握持点、换弹姿势）。
import * as THREE from 'three';
import { CFG } from './config.js';

// ———————————————————— 工具 ————————————————————
export function bevelBox(w, h, d, b = 0.005) {
  b = Math.min(b, w / 3, h / 3, d / 3);
  const s = new THREE.Shape();
  const hw = w / 2 - b, hh = h / 2 - b;
  s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, hh); s.lineTo(-hw, hh); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.0005, d - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, steps: 1 });
  g.center();
  return g;
}

// 侧面轮廓拉伸：pts 为 [z, y] 点列（枪体侧视图），沿 x 方向拉伸 width
export function profileGeo(pts, width, bevel = 0.002) {
  const s = new THREE.Shape();
  pts.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
  s.closePath();
  const depth = Math.max(0.001, width - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1 });
  g.translate(0, 0, -depth / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}

// 弧形弹匣轮廓：L 长度，curve 总弯曲角（弧度，向前弯），depth 前后厚度
function curvedMagPts(L, curve, depth, n = 8) {
  const back = [], front = [];
  let z = 0, y = 0;
  for (let i = 0; i <= n; i++) {
    const a = curve * i / n;
    const nz = Math.cos(a), ny = -Math.sin(a);
    back.push([z + nz * depth / 2, y + ny * depth / 2]);
    front.push([z - nz * depth / 2, y - ny * depth / 2]);
    if (i < n) {
      const am = curve * (i + 0.5) / n;
      z -= Math.sin(am) * L / n;
      y -= Math.cos(am) * L / n;
    }
  }
  return { pts: back.concat(front.reverse()), end: [z, y] };
}

let _M = null;
export function gunMats() {
  if (_M) return _M;
  const std = (color, metalness, roughness, extra = {}) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
  _M = {
    metal: std(0x30353b, 0.75, 0.36),
    gunmetal: std(0x2b2e33, 0.7, 0.42),
    gunmetal2: std(0x383c42, 0.7, 0.4),
    steel: std(0x45494f, 0.85, 0.3),
    black: std(0x1a1b1d, 0.25, 0.6),
    poly: std(0x1e2125, 0.05, 0.72),
    panel: std(0x4a525c, 0.6, 0.42),
    dark: std(0x0c0d0f, 0.2, 0.9),
    accent: std(0xff8a1e, 0, 0.4, { emissive: 0xff6a00, emissiveIntensity: 0.55 }),
    brass: std(0xc9a24f, 0.9, 0.25),
    copper: std(0xb8693a, 0.85, 0.3),
    tip: std(0xff7a1a, 0.3, 0.4, { emissive: 0x401000 }),
    rubber: std(0x151515, 0, 0.95),
    wood: std(0x8a4b26, 0, 0.55),
    woodDark: std(0x5e3119, 0, 0.6),
    bakelite: std(0x93421d, 0.1, 0.45),
    gripBrown: std(0x3d2216, 0.05, 0.6),
    fde: std(0xb39a72, 0.05, 0.75),
    fdeDark: std(0x8f7a58, 0.05, 0.75),
    magPoly: std(0x262728, 0.05, 0.7),
    glove: std(0x3b3a33, 0, 0.9),
    knuckle: std(0x2a2a25, 0, 0.8),
    sleeve: std(0x55603f, 0, 0.95),
    cuff: std(0x434c31, 0, 0.95),
    lens: new THREE.MeshStandardMaterial({ color: 0x9fc8ff, transparent: true, opacity: 0.16, metalness: 0.5, roughness: 0.05, depthWrite: false }),
  };
  return _M;
}

class Builder {
  constructor(g) { this.g = g; }
  add(geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = this.g) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  }
  box(w, h, d, mat, x, y, z, o = {}) { return this.add(bevelBox(w, h, d, o.b ?? 0.004), mat, x, y, z, o.rx || 0, o.ry || 0, o.rz || 0, o.p || this.g); }
  cylZ(r, l, mat, x, y, z, o = {}) { return this.add(new THREE.CylinderGeometry(o.r1 ?? r, r, l, o.seg || 12), mat, x, y, z, Math.PI / 2, 0, o.rz || 0, o.p || this.g); }
  cylY(r, h, mat, x, y, z, o = {}) { return this.add(new THREE.CylinderGeometry(o.r1 ?? r, r, h, o.seg || 12), mat, x, y, z, o.rx || 0, 0, o.rz || 0, o.p || this.g); }
  prof(pts, w, mat, o = {}) { return this.add(profileGeo(pts, w, o.b ?? 0.002), mat, o.x || 0, o.y || 0, o.z || 0, o.rx || 0, 0, 0, o.p || this.g); }
  // 皮卡汀尼导轨（带齿）
  rail(len, y, zc, mat, o = {}) {
    const w = o.w || 0.022;
    this.box(w, 0.008, len, mat, 0, y + 0.004, zc, { b: 0.0015, p: o.p });
    const n = Math.floor(len / 0.01 / 2);
    for (let i = 0; i < n; i++) this.box(w + 0.003, 0.005, 0.0052, mat, 0, y + 0.0095, zc - len / 2 + 0.006 + i * 0.02, { b: 0.001, p: o.p });
  }
  // 弧形弹匣（返回 Group，原点在弹匣顶部中心）
  curvedMag(L, curve, depth, width, mat, o = {}) {
    const grp = new THREE.Group();
    const { pts, end } = curvedMagPts(L, curve, depth);
    this.prof(pts, width, mat, { p: grp, b: 0.0025 });
    // 托底板
    this.box(width + 0.006, 0.012, depth + 0.012, o.plate || mat, 0, end[1] - 0.004, end[0], { rx: curve, b: 0.003, p: grp });
    if (o.ribs) {
      for (let i = 1; i < 4; i++) {
        const a = curve * i / 4;
        const p = curvedMagPts(L * i / 4, curve * i / 4, 0).end;
        this.box(width + 0.002, 0.005, depth * 0.9, o.ribs, 0, p[1], p[0], { rx: a, b: 0.001, p: grp });
      }
    }
    if (o.round) { // 顶部可见的子弹
      const M = gunMats();
      this.cylZ(o.round, depth * 0.7, M.brass, 0, 0.004, depth * 0.05, { seg: 8, p: grp });
      this.add(new THREE.ConeGeometry(o.round * 0.9, depth * 0.3, 8), o.roundTip || M.copper, 0, 0.004, -depth * 0.45, -Math.PI / 2, 0, 0, grp);
    }
    return { grp, len: Math.hypot(end[0], end[1]), end };
  }
}

function base(group) {
  return {
    group,
    magRot: 0, magTravel: 1, magLen: 0.2,
    magHand: [-0.04, -0.1, 0.0],
    chargeTravel: 0.08, boltFire: 0.03, handleReciprocates: false,
    flashScale: 0.5, flashSide: false,
    casing: { r: 0.0055, l: 0.04, pos: [0.03, 0.02, -0.03], speed: 1 },
    rail: null, under: null, stock: null, optParent: null, mount: null,
  };
}

// ———————————————————— HC-30 重型机炮（科幻）————————————————————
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
let _holoTex = null;
export function holoReticle() { return _holoTex || (_holoTex = reticleTexture()); }

function buildHC30() {
  const M = gunMats();
  const g = new THREE.Group();
  const B = new Builder(g);
  const r = base(g);
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x2b2f34, metalness: 0.8, roughness: 0.32, emissive: 0xff3a00, emissiveIntensity: 0 });
  r.heatMat = barrelMat;
  // 机匣
  B.box(0.12, 0.09, 0.42, M.metal, 0, -0.03, 0.02, { b: 0.005 });
  B.box(0.115, 0.07, 0.44, M.panel, 0, 0.045, 0.0, { b: 0.005 });
  for (const sx of [-1, 1]) {
    B.box(0.004, 0.016, 0.3, M.accent, sx * 0.059, 0.02, 0.0, { b: 0.001 });
    for (const zz of [-0.15, 0.12]) B.add(new THREE.CylinderGeometry(0.007, 0.007, 0.006, 6), M.metal, sx * 0.061, -0.03, zz, 0, 0, Math.PI / 2);
  }
  B.box(0.045, 0.014, 0.36, M.metal, 0, 0.087, -0.02, { b: 0.002 });
  for (let i = 0; i < 12; i++) B.box(0.05, 0.008, 0.012, M.metal, 0, 0.097, -0.18 + i * 0.028, { b: 0.001 });
  B.box(0.004, 0.042, 0.1, M.dark, 0.0585, 0.03, -0.03, { b: 0.001 });
  r.bolt = B.box(0.012, 0.03, 0.09, M.metal, 0.056, 0.03, -0.03, { b: 0.002 });
  B.box(0.012, 0.03, 0.04, M.panel, 0.064, 0.03, 0.045, { b: 0.002 });
  r.handle = B.box(0.028, 0.02, 0.03, M.accent, -0.07, 0.045, -0.14, { b: 0.004 });
  // 全息瞄具（机炮自带）
  B.box(0.05, 0.028, 0.085, M.poly, 0, 0.108, 0.02);
  for (const sx of [-1, 1]) B.box(0.008, 0.058, 0.072, M.poly, sx * 0.027, 0.15, 0.02, { b: 0.002 });
  B.box(0.062, 0.01, 0.076, M.poly, 0, 0.183, 0.02, { b: 0.002 });
  B.add(new THREE.PlaneGeometry(0.046, 0.052), M.lens, 0, 0.153, -0.014);
  const ret = B.add(new THREE.PlaneGeometry(0.016, 0.016), new THREE.MeshBasicMaterial({ map: holoReticle(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 0, 0.155, -0.012);
  ret.renderOrder = 5;
  // 弹药屏
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 64;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  B.box(0.06, 0.034, 0.012, M.poly, 0, 0.098, 0.2, { rx: -0.9, b: 0.003 });
  B.add(new THREE.PlaneGeometry(0.05, 0.025), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), 0, 0.103, 0.205, -0.9);
  r.ammoScreen = { canvas, tex };
  // 护木、枪管、制退器
  B.box(0.1, 0.1, 0.34, M.poly, 0, 0.01, -0.39, { b: 0.008 });
  for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) B.box(0.004, 0.032, 0.045, M.dark, sx * 0.0505, 0.015, -0.28 - i * 0.065, { b: 0.001 });
  B.box(0.03, 0.012, 0.3, M.metal, 0, 0.065, -0.39, { b: 0.002 });
  B.cylZ(0.026, 0.46, barrelMat, 0, 0.02, -0.79, { seg: 14 });
  B.box(0.05, 0.045, 0.04, M.metal, 0, 0.035, -0.62);
  B.cylZ(0.031, 0.02, M.accent, 0, 0.02, -0.95, { seg: 14 });
  B.box(0.072, 0.066, 0.15, M.metal, 0, 0.02, -1.05, { b: 0.008 });
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) B.box(0.004, 0.034, 0.026, M.dark, sx * 0.0365, 0.02, -1.0 - i * 0.04, { b: 0.001 });
  B.add(new THREE.CylinderGeometry(0.018, 0.018, 0.004, 12), M.dark, 0, 0.02, -1.126, Math.PI / 2);
  // 握把、扳机、枪托、前握把、弹匣井
  B.box(0.045, 0.125, 0.065, M.poly, 0, -0.12, 0.135, { rx: 0.3, b: 0.008 });
  B.box(0.012, 0.008, 0.085, M.metal, 0, -0.103, 0.065, { b: 0.002 });
  B.box(0.012, 0.04, 0.008, M.metal, 0, -0.087, 0.024, { b: 0.002 });
  B.box(0.006, 0.026, 0.008, M.accent, 0, -0.086, 0.06, { rx: 0.2, b: 0.001 });
  B.cylZ(0.02, 0.15, M.metal, 0, 0.02, 0.3);
  B.box(0.06, 0.11, 0.2, M.poly, 0, -0.005, 0.4, { b: 0.01 });
  B.box(0.055, 0.026, 0.12, M.poly, 0, 0.06, 0.39, { b: 0.006 });
  B.box(0.066, 0.13, 0.026, M.rubber, 0, -0.01, 0.51, { b: 0.006 });
  B.add(new THREE.CylinderGeometry(0.021, 0.019, 0.1, 10), M.poly, 0, -0.09, -0.38);
  B.box(0.088, 0.05, 0.135, M.metal, 0, -0.068, -0.03);
  // 弹匣
  const mag = new THREE.Group();
  B.box(0.07, 0.14, 0.12, M.panel, 0, -0.07, 0, { b: 0.006, p: mag });
  B.box(0.07, 0.12, 0.115, M.panel, 0, -0.18, -0.014, { rx: 0.18, b: 0.006, p: mag });
  B.box(0.08, 0.02, 0.13, M.poly, 0, -0.245, -0.03, { rx: 0.18, b: 0.005, p: mag });
  for (const sx of [-1, 1]) B.box(0.004, 0.18, 0.02, M.accent, sx * 0.0365, -0.11, 0.03, { rx: 0.08, b: 0.001, p: mag });
  for (const sx of [-1, 1]) {
    B.cylZ(0.016, 0.1, M.brass, sx * 0.017, 0.004, 0.005, { seg: 10, p: mag });
    B.add(new THREE.ConeGeometry(0.014, 0.035, 10), M.tip, sx * 0.017, 0.004, -0.062, -Math.PI / 2, 0, 0, mag);
  }
  g.add(mag);
  Object.assign(r, {
    mag, magPos: [0, -0.075, -0.03], magLen: 0.255, magHand: [-0.055, -0.13, 0.0],
    magDebris: { size: [0.075, 0.26, 0.12], color: 0x4a525c },
    boltFire: 0.05, chargeTravel: 0.11, handleAxis: 'z',
    muzzle: new THREE.Object3D(), flashScale: 1, flashSide: true,
    sight: { y: 0.155, z: -0.012, eye: 0.328 },
    base: [0.2, -0.215, -0.6],
    H0: [-0.012, -0.125, -0.38], CH: [-0.09, 0.045, -0.14], CHB: [-0.09, 0.045, -0.03],
    reloadPose: { R: [0.18, 0.22, -0.5], P: [-0.12, 0.17, -0.1] },
    chargePose: { R: [0.12, -0.35, -0.28], P: [0.03, -0.02, 0.02] },
    grip: { pos: [0.006, -0.12, 0.14], rx: 0.3 },
    casing: { r: 0.016, l: 0.09, pos: [0.07, 0.035, -0.03], speed: 1 },
  });
  r.muzzle.position.set(0, 0.02, -1.13);
  g.add(r.muzzle);
  return r;
}

// ———————————————————— AKM：木质护木/枪托、导气管、香蕉弹匣、斜切制退器 ————————————————————
function buildAK() {
  const M = gunMats();
  const g = new THREE.Group();
  const B = new Builder(g);
  const r = base(g);
  // 机匣 + 防尘盖（带横向加强筋）
  B.box(0.048, 0.07, 0.33, M.gunmetal, 0, 0, -0.035);
  B.prof([[-0.14, 0.034], [0.125, 0.034], [0.13, 0.045], [0.11, 0.056], [-0.14, 0.056]], 0.044, M.gunmetal2);
  for (let i = 0; i < 3; i++) B.box(0.046, 0.004, 0.008, M.gunmetal, 0, 0.057, 0.02 + i * 0.03, { b: 0.001 });
  // 表尺座 + 表尺
  B.box(0.034, 0.03, 0.05, M.gunmetal, 0, 0.042, -0.225);
  B.box(0.02, 0.006, 0.055, M.steel, 0, 0.06, -0.232, { b: 0.0015 });
  B.box(0.012, 0.008, 0.006, M.steel, 0, 0.066, -0.205, { b: 0.001 });
  // 上护木（包住导气管）+ 导气管
  B.box(0.036, 0.03, 0.16, M.wood, 0, 0.052, -0.33, { b: 0.01 });
  B.cylZ(0.011, 0.1, M.gunmetal, 0, 0.052, -0.46);
  // 下护木（指槽）
  B.box(0.058, 0.062, 0.2, M.wood, 0, -0.005, -0.34, { b: 0.012 });
  for (const sx of [-1, 1]) for (const zz of [-0.3, -0.38]) B.box(0.003, 0.034, 0.014, M.woodDark, sx * 0.0293, -0.004, zz, { b: 0.001 });
  B.box(0.05, 0.012, 0.02, M.gunmetal, 0, -0.004, -0.235, { b: 0.002 }); // 护木箍
  // 枪管、导气箍、准星座（护耳）、斜切制退器
  B.cylZ(0.0105, 0.44, M.steel, 0, 0, -0.46);
  B.box(0.03, 0.075, 0.035, M.gunmetal, 0, 0.022, -0.515);
  B.box(0.026, 0.05, 0.035, M.gunmetal, 0, 0.012, -0.6);
  for (const sx of [-1, 1]) B.box(0.004, 0.042, 0.012, M.gunmetal, sx * 0.011, 0.052, -0.6, { b: 0.001 });
  B.cylY(0.0018, 0.036, M.steel, 0, 0.051, -0.6, { seg: 6 });
  B.cylZ(0.0135, 0.045, M.steel, 0, 0, -0.68);
  B.box(0.026, 0.012, 0.03, M.steel, 0, -0.012, -0.697, { rx: 0.5, b: 0.002 });
  // 抛壳窗 + 枪机框 + 右侧拉机柄（随射击往复）
  B.box(0.002, 0.022, 0.08, M.dark, 0.0245, 0.018, -0.04, { b: 0.0005 });
  r.bolt = B.box(0.004, 0.016, 0.07, M.steel, 0.0245, 0.018, -0.05, { b: 0.001 });
  r.handle = new THREE.Group();
  r.handle.position.set(0.026, 0.02, -0.1);
  B.box(0.022, 0.012, 0.014, M.steel, 0.011, 0, 0, { b: 0.003, p: r.handle });
  g.add(r.handle);
  r.handleReciprocates = true;
  // 快慢机（右侧大拨片）
  B.box(0.003, 0.016, 0.1, M.steel, 0.0258, 0.012, 0.02, { b: 0.001 });
  // 扳机护圈 + 扳机
  B.box(0.008, 0.004, 0.075, M.gunmetal, 0, -0.07, 0.03, { b: 0.001 });
  B.box(0.008, 0.035, 0.004, M.gunmetal, 0, -0.055, -0.006, { b: 0.001 });
  B.box(0.006, 0.022, 0.006, M.steel, 0, -0.048, 0.025, { rx: -0.3, b: 0.001 });
  // 握把（棕色）
  B.prof([[0.055, -0.035], [0.1, -0.035], [0.15, -0.14], [0.103, -0.145]], 0.032, M.gripBrown, { b: 0.004 });
  // 木枪托（AKM 下垂造型）
  r.stock = new THREE.Group();
  B.prof([[0.12, 0.03], [0.5, -0.008], [0.525, -0.018], [0.525, -0.135], [0.5, -0.14], [0.3, -0.09], [0.12, -0.035]], 0.042, M.wood, { p: r.stock, b: 0.004 });
  B.box(0.045, 0.13, 0.008, M.gunmetal, 0, -0.075, 0.53, { b: 0.002, p: r.stock });
  g.add(r.stock);
  // 弹匣：香蕉弹匣（胶木橙），带横筋
  const mm = B.curvedMag(0.25, 0.72, 0.072, 0.03, M.bakelite, { ribs: M.bakelite, round: 0.0055, plate: M.gunmetal });
  B.box(0.04, 0.02, 0.07, M.gunmetal, 0, -0.04, -0.03, { b: 0.002 }); // 弹匣井口
  g.add(mm.grp);
  Object.assign(r, {
    mag: mm.grp, magPos: [0, -0.035, -0.03], magLen: mm.len, magEnd: mm.end, magHand: [-0.035, -0.11, -0.02],
    magDebris: { size: [0.03, 0.24, 0.08], color: 0x93421d },
    boltFire: 0.035, chargeTravel: 0.1,
    muzzle: new THREE.Object3D(), flashScale: 0.55,
    sight: { y: 0.069, z: -0.235, eye: 0.3 },
    rail: { y: 0.056, z: 0.0, mount: 'side' },
    under: { y: -0.036, z: -0.37 },
    base: [0.165, -0.185, -0.36],
    H0: [-0.035, -0.03, -0.35], CH: [0.05, 0.03, -0.1], CHB: [0.05, 0.03, 0.0],
    reloadPose: { R: [0.18, 0.24, -0.42], P: [-0.07, 0.145, -0.08] },
    chargePose: { R: [0.12, 0.28, 0.45], P: [-0.04, 0.07, -0.04] },
    grip: { pos: [0.004, -0.088, 0.105], rx: -0.42 },
    casing: { r: 0.0055, l: 0.039, pos: [0.03, 0.02, -0.04], speed: 1.2 },
  });
  r.muzzle.position.set(0, 0, -0.705);
  g.add(r.muzzle);
  return r;
}

// ———————————————————— M4A1 改装：双色、长 M-LOK 护木、全长导轨、伸缩枪托、后拉式拉机柄 ————————————————————
function buildAR() {
  const M = gunMats();
  const g = new THREE.Group();
  const B = new Builder(g);
  const r = base(g);
  // 下机匣 + 弹匣井扩口
  B.prof([[-0.085, 0.0], [0.12, 0.0], [0.125, -0.028], [0.075, -0.05], [-0.02, -0.05], [-0.085, -0.035]], 0.046, M.black);
  B.box(0.05, 0.034, 0.08, M.black, 0, -0.062, -0.04);
  // 上机匣 + 导轨
  B.box(0.044, 0.045, 0.27, M.black, 0, 0.0225, -0.005);
  B.rail(0.27, 0.045, -0.005, M.black);
  // 抛壳窗、枪机、助推器、弹壳偏转器
  B.box(0.002, 0.02, 0.06, M.dark, 0.0225, 0.022, 0.02, { b: 0.0005 });
  r.bolt = B.box(0.003, 0.014, 0.05, M.steel, 0.0225, 0.022, 0.02, { b: 0.001 });
  B.cylZ(0.0065, 0.03, M.black, 0.026, 0.032, 0.085);
  B.box(0.008, 0.018, 0.016, M.black, 0.026, 0.034, 0.06, { b: 0.002 });
  // T 形拉机柄（后拉，不随射击往复）
  r.handle = new THREE.Group();
  r.handle.position.set(0, 0.036, 0.135);
  B.box(0.012, 0.01, 0.03, M.black, 0, 0, 0, { b: 0.002, p: r.handle });
  B.box(0.05, 0.009, 0.012, M.black, 0, 0, 0.016, { b: 0.003, p: r.handle });
  g.add(r.handle);
  // 长 M-LOK 护木（八角形，沙色）+ 槽 + 顶部导轨
  const hg = B.add(new THREE.CylinderGeometry(0.034, 0.034, 0.39, 8), M.fde, 0, 0.018, -0.335, Math.PI / 2, 0, 0);
  hg.rotation.set(Math.PI / 2, Math.PI / 8, 0);
  for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) B.box(0.003, 0.009, 0.035, M.dark, sx * 0.0318, 0.018, -0.2 - i * 0.065, { b: 0.0008 });
  for (let i = 0; i < 4; i++) B.box(0.009, 0.003, 0.035, M.dark, 0, -0.0145, -0.23 - i * 0.07, { b: 0.0008 });
  B.rail(0.39, 0.045, -0.335, M.black);
  // 枪管 + 鸟笼消焰器（放入独立 Group，装消音器/补偿器时整体隐藏）
  B.cylZ(0.0095, 0.1, M.steel, 0, 0.018, -0.58);
  const fh = new THREE.Group();
  B.cylZ(0.011, 0.05, M.black, 0, 0.018, -0.655, { p: fh });
  for (let i = 0; i < 4; i++) B.box(0.004, 0.003, 0.03, M.dark, Math.cos(i * Math.PI / 2) * 0.0105, 0.018 + Math.sin(i * Math.PI / 2) * 0.0105, -0.66, { b: 0.0005, p: fh });
  g.add(fh);
  r.flashHider = fh;
  // 折叠机械瞄具（后照门改为环形觇孔，装光学瞄具后自动折倒）
  const rear = new THREE.Group(); rear.position.set(0, 0.058, 0.1);
  B.box(0.022, 0.008, 0.025, M.black, 0, 0.003, 0, { b: 0.001, p: rear });
  for (const sx of [-1, 1]) B.box(0.0035, 0.026, 0.008, M.black, sx * 0.01, 0.018, 0, { b: 0.0008, p: rear });
  B.add(new THREE.TorusGeometry(0.0075, 0.002, 6, 16), M.black, 0, 0.028, 0, 0, 0, 0, rear);
  g.add(rear);
  const front = new THREE.Group(); front.position.set(0, 0.058, -0.5);
  B.box(0.02, 0.008, 0.02, M.black, 0, 0.003, 0, { b: 0.001, p: front });
  for (const sx of [-1, 1]) B.box(0.003, 0.024, 0.008, M.black, sx * 0.009, 0.019, 0, { b: 0.0008, p: front });
  B.box(0.0024, 0.012, 0.003, M.black, 0, 0.022, 0, { b: 0.0004, p: front });
  g.add(front);
  r.buis = [rear, front];
  // 缓冲管 + CTR 伸缩枪托（沙色）
  B.cylZ(0.016, 0.22, M.black, 0, 0.02, 0.24);
  r.stock = new THREE.Group();
  B.prof([[0.22, 0.045], [0.38, 0.05], [0.395, 0.04], [0.395, -0.085], [0.37, -0.085], [0.29, -0.03], [0.22, -0.012]], 0.046, M.fde, { p: r.stock, b: 0.004 });
  B.box(0.048, 0.135, 0.012, M.rubber, 0, -0.02, 0.402, { b: 0.003, p: r.stock });
  g.add(r.stock);
  // 人体工学握把（沙色）+ 扳机护圈 + 扳机 + 保险
  B.prof([[0.055, -0.045], [0.1, -0.045], [0.155, -0.14], [0.112, -0.147], [0.09, -0.1]], 0.032, M.fde, { b: 0.004 });
  B.box(0.012, 0.004, 0.07, M.black, 0, -0.075, 0.02, { b: 0.001 });
  B.box(0.005, 0.02, 0.005, M.steel, 0, -0.058, 0.015, { rx: -0.25, b: 0.001 });
  B.box(0.004, 0.006, 0.018, M.black, 0.025, -0.012, 0.07, { b: 0.001 });
  // 弹匣（STANAG，轻微弧度，聚合物）
  const mm = B.curvedMag(0.19, 0.26, 0.062, 0.026, M.magPoly, { round: 0.0048, roundTip: M.copper });
  for (let i = 0; i < 3; i++) B.box(0.028, 0.003, 0.05, M.dark, 0, -0.1 - i * 0.012, 0.0 - i * 0.0015, { rx: 0.1, b: 0.0005, p: mm.grp });
  g.add(mm.grp);
  Object.assign(r, {
    mag: mm.grp, magPos: [0, -0.05, -0.04], magLen: mm.len, magEnd: mm.end, magHand: [-0.035, -0.1, 0.0],
    magDebris: { size: [0.026, 0.2, 0.065], color: 0x262728 },
    boltFire: 0.03, chargeTravel: 0.07,
    muzzle: new THREE.Object3D(), flashScale: 0.45,
    sight: { y: 0.086, z: 0.1, eye: 0.27 },
    rail: { y: 0.058, z: -0.02 },
    under: { y: -0.016, z: -0.4 },
    base: [0.15, -0.18, -0.36],
    H0: [-0.03, -0.012, -0.4], CH: [0.0, 0.05, 0.135], CHB: [0.0, 0.05, 0.205],
    reloadPose: { R: [0.18, 0.24, -0.42], P: [-0.07, 0.135, -0.07] },
    chargePose: { R: [0.22, -0.16, 0.12], P: [-0.02, 0.08, -0.12] },
    grip: { pos: [0.006, -0.09, 0.112], rx: -0.42 },
    casing: { r: 0.0048, l: 0.045, pos: [0.03, 0.022, 0.02], speed: 1.1 },
  });
  r.muzzle.position.set(0, 0.018, -0.68);
  g.add(r.muzzle);
  return r;
}

// ———————————————————— MP5：细长机匣、前置拉机柄管、环形准星罩、鼓形照门、大弧度弹匣、伸缩枪托 ————————————————————
function buildSMG() {
  const M = gunMats();
  const g = new THREE.Group();
  const B = new Builder(g);
  const r = base(g);
  B.cylZ(0.026, 0.27, M.black, 0, 0.018, 0.005, { seg: 14 });
  B.box(0.048, 0.03, 0.26, M.black, 0, -0.003, 0.005, { b: 0.004 });
  // 拉机柄管 + 拉机柄（左前）
  B.cylZ(0.011, 0.24, M.black, 0, 0.05, -0.25);
  B.cylZ(0.0125, 0.012, M.gunmetal, 0, 0.05, -0.37);
  r.handle = new THREE.Group();
  r.handle.position.set(-0.012, 0.05, -0.31);
  B.box(0.026, 0.007, 0.012, M.gunmetal, -0.012, 0, 0, { rz: -0.35, b: 0.002, p: r.handle });
  B.box(0.012, 0.014, 0.014, M.gunmetal, -0.026, 0.004, 0, { b: 0.003, p: r.handle });
  g.add(r.handle);
  // 细长锥形护木
  B.prof([[-0.13, 0.03], [-0.33, 0.026], [-0.345, 0.015], [-0.345, -0.028], [-0.33, -0.036], [-0.13, -0.042]], 0.048, M.poly, { b: 0.006 });
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) B.box(0.002, 0.03, 0.006, M.dark, sx * 0.025, -0.005, -0.18 - i * 0.05, { b: 0.0005 });
  // 枪管 + 三凸耳 + 环形准星罩
  B.cylZ(0.0095, 0.09, M.steel, 0, 0.018, -0.39);
  B.cylZ(0.012, 0.016, M.gunmetal, 0, 0.018, -0.42, { seg: 6 });
  B.box(0.02, 0.04, 0.02, M.black, 0, 0.045, -0.36, { b: 0.002 });
  B.add(new THREE.TorusGeometry(0.0135, 0.0028, 6, 16), M.black, 0, 0.068, -0.36);
  B.box(0.002, 0.012, 0.002, M.black, 0, 0.061, -0.36, { b: 0.0004 });
  // 鼓形照门（中间开孔便于机瞄透过看前方环形准星罩）
  B.box(0.024, 0.014, 0.028, M.black, 0, 0.05, 0.11, { b: 0.002 });
  for (const sx of [-1, 1]) B.box(0.005, 0.018, 0.02, M.gunmetal, sx * 0.0095, 0.065, 0.11, { b: 0.0015 });
  B.add(new THREE.TorusGeometry(0.0075, 0.0022, 6, 16), M.gunmetal, 0, 0.068, 0.11);
  // 抛壳窗 + 枪机
  B.box(0.002, 0.018, 0.05, M.dark, 0.0255, 0.02, -0.03, { b: 0.0005 });
  r.bolt = B.box(0.003, 0.012, 0.04, M.steel, 0.0255, 0.02, -0.03, { b: 0.0008 });
  // 弹匣井 + 弹匣（大弧度）
  B.box(0.03, 0.03, 0.055, M.black, 0, -0.03, -0.05, { b: 0.002 });
  const mm = B.curvedMag(0.2, 0.62, 0.04, 0.022, M.black, { round: 0.0045 });
  g.add(mm.grp);
  // 扳机组（大护圈）+ 握把
  B.box(0.04, 0.018, 0.13, M.poly, 0, -0.026, 0.065, { b: 0.003 });
  B.box(0.014, 0.006, 0.085, M.poly, 0, -0.078, 0.035, { b: 0.002 });
  B.box(0.014, 0.05, 0.008, M.poly, 0, -0.055, -0.006, { b: 0.002 });
  B.box(0.005, 0.02, 0.005, M.steel, 0, -0.05, 0.03, { rx: -0.25, b: 0.001 });
  B.prof([[0.06, -0.03], [0.108, -0.03], [0.148, -0.13], [0.105, -0.137]], 0.03, M.poly, { b: 0.004 });
  B.box(0.004, 0.012, 0.012, M.steel, -0.021, -0.022, 0.085, { b: 0.001 }); // 快慢机
  // A3 伸缩枪托（两根导杆 + 托板）
  r.stock = new THREE.Group();
  for (const sx of [-1, 1]) {
    B.cylZ(0.0045, 0.2, M.gunmetal, sx * 0.019, 0.012, 0.24, { seg: 6, p: r.stock });
    B.cylZ(0.0045, 0.2, M.gunmetal, sx * 0.019, -0.022, 0.24, { seg: 6, p: r.stock });
  }
  B.box(0.05, 0.11, 0.014, M.gunmetal, 0, -0.012, 0.345, { b: 0.003, p: r.stock });
  B.box(0.052, 0.112, 0.01, M.rubber, 0, -0.012, 0.356, { b: 0.003, p: r.stock });
  g.add(r.stock);
  Object.assign(r, {
    mag: mm.grp, magPos: [0, -0.045, -0.05], magLen: mm.len, magEnd: mm.end, magHand: [-0.03, -0.09, -0.02],
    magDebris: { size: [0.022, 0.19, 0.04], color: 0x1a1b1d },
    boltFire: 0.03, chargeTravel: 0.09,
    muzzle: new THREE.Object3D(), flashScale: 0.38,
    sight: { y: 0.068, z: 0.11, eye: 0.26 },
    rail: { y: 0.046, z: -0.005, mount: 'claw' },
    base: [0.14, -0.175, -0.33],
    H0: [-0.03, -0.02, -0.25], CH: [-0.036, 0.055, -0.31], CHB: [-0.036, 0.055, -0.22],
    reloadPose: { R: [0.18, 0.24, -0.42], P: [-0.06, 0.135, -0.06] },
    chargePose: { R: [0.12, -0.32, -0.32], P: [0.03, 0.04, -0.03] },
    grip: { pos: [0.005, -0.083, 0.115], rx: -0.42 },
    casing: { r: 0.0045, l: 0.02, pos: [0.03, 0.022, -0.03], speed: 0.9 },
  });
  r.muzzle.position.set(0, 0.018, -0.435);
  g.add(r.muzzle);
  return r;
}

// ———————————————————— G17：方正套筒（防滑纹）、聚合物套筒座、握把内弹匣、空仓挂机 ————————————————————
function buildPistol() {
  const M = gunMats();
  const g = new THREE.Group();
  const B = new Builder(g);
  const r = base(g);
  const slide = new THREE.Group();
  g.add(slide);
  B.prof([[-0.105, 0.02], [0.075, 0.02], [0.08, 0.028], [0.08, 0.052], [-0.098, 0.052], [-0.105, 0.045]], 0.026, M.black, { p: slide, b: 0.002 });
  for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) B.box(0.001, 0.022, 0.003, M.dark, sx * 0.0131, 0.036, 0.045 + i * 0.006, { b: 0.0003, p: slide });
  B.box(0.016, 0.002, 0.03, M.dark, 0, 0.0525, -0.02, { b: 0.0005, p: slide });
  // 准星/照门（随套筒运动）
  for (const sx of [-1, 1]) B.box(0.007, 0.008, 0.008, M.black, sx * 0.0065, 0.0565, 0.068, { b: 0.001, p: slide });
  B.box(0.004, 0.007, 0.006, M.black, 0, 0.0555, -0.092, { b: 0.0008, p: slide });
  B.cylZ(0.0075, 0.008, M.dark, 0, 0.035, -0.106, { p: slide });
  // 套筒座（带下导轨）+ 扳机护圈 + 扳机
  B.prof([[-0.1, 0.02], [0.03, 0.02], [0.03, 0.0], [-0.095, 0.002], [-0.1, 0.008]], 0.024, M.poly, { b: 0.002 });
  B.box(0.012, 0.004, 0.05, M.poly, 0, -0.022, -0.012, { b: 0.001 });
  B.box(0.012, 0.024, 0.005, M.poly, 0, -0.01, -0.038, { b: 0.001 });
  B.box(0.005, 0.018, 0.005, M.steel, 0, -0.008, -0.012, { rx: -0.2, b: 0.001 });
  // 握把（防滑纹）
  B.prof([[-0.005, 0.003], [0.047, 0.004], [0.076, -0.094], [0.026, -0.1]], 0.03, M.poly, { b: 0.003 });
  for (const sx of [-1, 1]) B.box(0.001, 0.05, 0.03, M.dark, sx * 0.0156, -0.045, 0.032, { rx: -0.29, b: 0.0003 });
  // 弹匣（在握把内，只露出托底板）
  const mag = new THREE.Group();
  B.box(0.021, 0.098, 0.03, M.black, 0, -0.049, 0, { b: 0.002, p: mag });
  B.box(0.029, 0.008, 0.042, M.poly, 0, -0.103, 0.002, { b: 0.002, p: mag });
  g.add(mag);
  Object.assign(r, {
    mag, magPos: [0, 0.0, 0.021], magRot: -0.29, magLen: 0.105, magHand: [-0.03, -0.09, 0.02], magTravel: 0.7,
    magDebris: { size: [0.022, 0.11, 0.032], color: 0x1a1b1d },
    bolt: slide, boltFire: 0.028, chargeTravel: 0.042, slideLock: true, handle: null,
    muzzle: new THREE.Object3D(), flashScale: 0.32,
    sight: { y: 0.059, z: 0.068, eye: 0.31 },
    rail: { y: 0.052, z: 0.02, mount: 'slide' }, optParent: slide,
    base: [0.11, -0.15, -0.33],
    H0: [-0.03, -0.05, 0.03], CH: [0.0, 0.06, 0.06], CHB: [0.0, 0.06, 0.1],
    reloadPose: { R: [0.22, 0.22, -0.38], P: [-0.05, 0.095, -0.02] },
    chargePose: { R: [0.16, -0.24, -0.28], P: [-0.01, 0.06, -0.05] },
    grip: { pos: [0.004, -0.045, 0.045], rx: -0.3 },
    casing: { r: 0.0045, l: 0.019, pos: [0.015, 0.05, -0.02], speed: 0.8 },
  });
  r.muzzle.position.set(0, 0.035, -0.11);
  slide.add(r.muzzle); // 枪口跟着套筒（视觉上差别极小，但挂消音器时更合理）
  return r;
}

// ———————————————————— 武器定义 ————————————————————
export const WEAPON_ORDER = ['hc30', 'ar', 'ak', 'smg', 'pistol'];

const ALL_MUZZLE = ['suppressor', 'compensator', 'brake'];
const ALL_OPTIC = ['reddot', 'holo', 'scope'];
export const GUNS = {
  hc30: {
    name: 'HC-30 重型机炮', cls: '高爆弹 · 威力最大', modes: ['auto'], slots: {}, defaults: {},
    build: buildHC30, cfg: () => CFG.weapon, explosive: true, sound: 'hc30',
  },
  ar: {
    name: 'M4A1 改装步枪', cls: '5.56 突击步枪', modes: ['auto', 'semi'],
    slots: { muzzle: ALL_MUZZLE, optic: ALL_OPTIC, underbarrel: ['vgrip', 'agrip'], mag: ['extmag', 'fastmag'], stock: ['heavystock', 'lightstock'] },
    defaults: { muzzle: 'compensator', optic: 'holo', underbarrel: 'vgrip' },
    build: buildAR, cfg: () => CFG.guns.ar, sound: 'ar',
  },
  ak: {
    name: 'AKM 突击步枪', cls: '7.62 突击步枪', modes: ['auto', 'semi'],
    slots: { muzzle: ALL_MUZZLE, optic: ALL_OPTIC, underbarrel: ['vgrip', 'agrip'], mag: ['extmag', 'fastmag'], stock: ['heavystock', 'lightstock'] },
    defaults: {},
    build: buildAK, cfg: () => CFG.guns.ak, sound: 'ak',
  },
  smg: {
    name: 'MP5 冲锋枪', cls: '9mm 冲锋枪', modes: ['auto', 'semi'],
    slots: { muzzle: ['suppressor', 'compensator'], optic: ['reddot', 'holo'], mag: ['extmag', 'fastmag'], stock: ['heavystock', 'lightstock'] },
    defaults: {},
    build: buildSMG, cfg: () => CFG.guns.smg, sound: 'smg',
  },
  pistol: {
    name: 'G17 手枪', cls: '9mm 手枪', modes: ['semi'],
    slots: { muzzle: ['suppressor', 'compensator'], optic: ['reddot'], mag: ['extmag', 'fastmag'] },
    defaults: {},
    build: buildPistol, cfg: () => CFG.guns.pistol, sound: 'pistol',
  },
};
