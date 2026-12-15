// 武器定义 + 战地 3/4 质感第一人称枪模（程序化 PBR 金属/木纹/胶木/防滑贴图 + 高精度机械结构）。
// 坐标约定（枪体坐标）：x 向右，y 向上，-z 指向枪口；原点大致在弹匣井上方。
// 每个构建函数返回一个 rig：枪体 Group + 动画/挂点信息（弹匣、枪机、拉机柄、枪口、瞄准线、握持点、换弹姿势）。
import * as THREE from 'three';
import { CFG } from './config.js';
import { gunTextures } from './guntex.js';

// ———————————————————— 几何工具 ————————————————————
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
  const T = gunTextures();
  const std = (color, metalness, roughness, extra = {}) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
  const metalOpt = { map: T.metalColor, bumpMap: T.metalBump, bumpScale: 0.0025, roughnessMap: T.metalRough };
  const polyOpt = { bumpMap: T.polyBump, bumpScale: 0.0022 };
  const knurlOpt = { bumpMap: T.knurlBump, bumpScale: 0.0045 };
  _M = {
    metal: std(0x3a4048, 0.82, 0.42, metalOpt),
    gunmetal: std(0x30343a, 0.78, 0.46, metalOpt),
    gunmetal2: std(0x3f444c, 0.78, 0.44, metalOpt),
    steel: std(0x525861, 0.88, 0.34, metalOpt),
    chrome: std(0xb4bcc6, 0.94, 0.24, { bumpMap: T.metalBump, bumpScale: 0.0012 }),
    black: std(0x202226, 0.38, 0.58, { bumpMap: T.metalBump, bumpScale: 0.002, roughnessMap: T.metalRough }),
    poly: std(0x23272c, 0.08, 0.74, polyOpt),
    grip: std(0x1f2226, 0.06, 0.82, knurlOpt),
    panel: std(0x545d69, 0.68, 0.44, metalOpt),
    dark: std(0x0b0c0e, 0.2, 0.92),
    accent: std(0xff8a1e, 0.1, 0.38, { emissive: 0xff6a00, emissiveIntensity: 0.6 }),
    brass: std(0xd1aa54, 0.92, 0.24),
    copper: std(0xc2703d, 0.88, 0.28, { bumpMap: T.metalBump, bumpScale: 0.0015 }),
    tip: std(0xff7a1a, 0.3, 0.4, { emissive: 0x401000 }),
    rubber: std(0x17181a, 0.04, 0.94, knurlOpt),
    wood: std(0xffffff, 0.04, 0.56, { map: T.woodColor, bumpMap: T.woodBump, bumpScale: 0.0035 }),
    woodDark: std(0x7d4c2c, 0.04, 0.62, { map: T.woodColor, bumpMap: T.woodBump, bumpScale: 0.0035 }),
    bakelite: std(0xffffff, 0.14, 0.42, { map: T.bakeliteColor, bumpMap: T.polyBump, bumpScale: 0.002 }),
    gripBrown: std(0x4a2a1b, 0.08, 0.62, knurlOpt),
    fde: std(0xc0a67c, 0.12, 0.72, polyOpt),
    fdeDark: std(0x98825e, 0.14, 0.74, polyOpt),
    fdeGrip: std(0xb59b72, 0.08, 0.78, knurlOpt),
    magPoly: std(0x2a2c2f, 0.08, 0.72, polyOpt),
    magWindow: new THREE.MeshStandardMaterial({ color: 0x454a50, transparent: true, opacity: 0.42, metalness: 0.2, roughness: 0.18 }),
    redMark: std(0xc93028, 0.1, 0.45, { emissive: 0x3a0505, emissiveIntensity: 0.4 }),
    whiteMark: std(0xd8dde4, 0.05, 0.5),
    tritium: std(0x6dff88, 0, 0.2, { emissive: 0x44ff66, emissiveIntensity: 1.4 }),
    glove: std(0x3a3932, 0.05, 0.88, { bumpMap: T.fabricBump, bumpScale: 0.003 }),
    knuckle: std(0x242628, 0.22, 0.52, knurlOpt),
    sleeve: std(0xffffff, 0.02, 0.92, { map: T.camoColor, bumpMap: T.fabricBump, bumpScale: 0.004 }),
    cuff: std(0x464e34, 0.04, 0.9, { bumpMap: T.fabricBump, bumpScale: 0.0035 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x7ab8ff, transparent: true, opacity: 0.2, metalness: 0.7, roughness: 0.06, depthWrite: false }),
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
  cylZ(r, l, mat, x, y, z, o = {}) { return this.add(new THREE.CylinderGeometry(o.r1 ?? r, r, l, o.seg || 14), mat, x, y, z, Math.PI / 2, 0, o.rz || 0, o.p || this.g); }
  cylY(r, h, mat, x, y, z, o = {}) { return this.add(new THREE.CylinderGeometry(o.r1 ?? r, r, h, o.seg || 14), mat, x, y, z, o.rx || 0, 0, o.rz || 0, o.p || this.g); }
  cylX(r, l, mat, x, y, z, o = {}) { return this.add(new THREE.CylinderGeometry(o.r1 ?? r, r, l, o.seg || 10), mat, x, y, z, 0, 0, Math.PI / 2, o.p || this.g); }
  prof(pts, w, mat, o = {}) { return this.add(profileGeo(pts, w, o.b ?? 0.002), mat, o.x || 0, o.y || 0, o.z || 0, o.rx || 0, 0, 0, o.p || this.g); }
  // 铆钉 / 分解销（横穿 X 轴）
  pin(r, len, mat, x, y, z, o = {}) { return this.cylX(r, len, mat, x, y, z, { seg: 8, p: o.p }); }
  // 皮卡汀尼导轨（带中槽与斜齿）
  rail(len, y, zc, mat, o = {}) {
    const w = o.w || 0.022;
    this.box(w, 0.007, len, mat, 0, y + 0.0035, zc, { b: 0.0014, p: o.p });
    const n = Math.floor(len / 0.01 / 2);
    for (let i = 0; i < n; i++) {
      const zz = zc - len / 2 + 0.006 + i * 0.02;
      this.box(w + 0.003, 0.0045, 0.0052, mat, 0, y + 0.0088, zz, { b: 0.001, p: o.p });
    }
  }
  // 弧形弹匣（返回 Group，原点在弹匣顶部中心）
  curvedMag(L, curve, depth, width, mat, o = {}) {
    const grp = new THREE.Group();
    const { pts, end } = curvedMagPts(L, curve, depth);
    this.prof(pts, width, mat, { p: grp, b: 0.0025 });
    // 托底板
    this.box(width + 0.006, 0.013, depth + 0.012, o.plate || mat, 0, end[1] - 0.004, end[0], { rx: curve, b: 0.003, p: grp });
    if (o.ribs) {
      for (let i = 1; i < 4; i++) {
        const a = curve * i / 4;
        const p = curvedMagPts(L * i / 4, curve * i / 4, 0).end;
        this.box(width + 0.0028, 0.005, depth * 0.88, o.ribs, 0, p[1], p[0], { rx: a, b: 0.001, p: grp });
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

// ———————————————————— HC-30 重型机炮（硬核近未来军工）————————————————————
function reticleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,65,42,0.95)'; g.lineWidth = 5;
  g.beginPath(); g.arc(64, 64, 42, 0, Math.PI * 2); g.stroke();
  g.fillStyle = 'rgba(255,80,50,1)';
  g.beginPath(); g.arc(64, 64, 6, 0, Math.PI * 2); g.fill();
  for (const [x, y, w, h] of [[61, 6, 6, 16], [61, 106, 6, 16], [6, 61, 16, 6], [106, 61, 16, 6]]) g.fillRect(x, y, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let _holoTex = null;
export function holoReticle() { return _holoTex || (_holoTex = reticleTexture()); }

function buildHC30() {
  const M = gunMats();
  const T = gunTextures();
  const g = new THREE.Group();
  const B = new Builder(g);
  const r = base(g);
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0x333840, metalness: 0.86, roughness: 0.34,
    bumpMap: T.metalBump, bumpScale: 0.0025, roughnessMap: T.metalRough,
    emissive: 0xff3a00, emissiveIntensity: 0,
  });
  r.heatMat = barrelMat;

  // 双层重装机匣 + 斜切侧装甲板 + 六角螺栓阵列 + 紫铜导热管
  B.box(0.122, 0.092, 0.43, M.metal, 0, -0.03, 0.02, { b: 0.006 });
  B.box(0.116, 0.072, 0.45, M.panel, 0, 0.045, 0.0, { b: 0.006 });
  // 上机匣加强斜肩
  B.box(0.092, 0.022, 0.42, M.gunmetal, 0, 0.082, -0.01, { b: 0.004 });
  for (const sx of [-1, 1]) {
    // 侧装甲护板 + 战术警示橙线
    B.box(0.01, 0.052, 0.34, M.gunmetal2, sx * 0.062, -0.025, 0.01, { b: 0.003 });
    B.box(0.004, 0.014, 0.31, M.accent, sx * 0.062, 0.026, -0.01, { b: 0.001 });
    // 六角装甲螺栓
    for (const zz of [-0.15, -0.05, 0.05, 0.14]) {
      B.cylX(0.0065, 0.008, M.steel, sx * 0.066, -0.036, zz, { seg: 6 });
      B.cylX(0.005, 0.006, M.chrome, sx * 0.06, 0.058, zz, { seg: 6 });
    }
    // 侧置紫铜导热冷却管 + 固定卡箍
    B.cylZ(0.007, 0.28, M.copper, sx * 0.066, 0.006, -0.18, { seg: 10 });
    for (const zz of [-0.28, -0.18, -0.08]) B.box(0.016, 0.019, 0.014, M.black, sx * 0.064, 0.006, zz, { b: 0.002 });
  }
  // 顶部重型皮卡汀尼导轨
  B.rail(0.36, 0.09, -0.02, M.metal, { w: 0.048 });
  // 抛壳窗 + 亮钢重型枪机 + 弹壳偏转块 + 左侧橙色拉机柄
  B.box(0.006, 0.044, 0.105, M.dark, 0.059, 0.032, -0.03, { b: 0.001 });
  r.bolt = B.box(0.012, 0.032, 0.092, M.chrome, 0.056, 0.032, -0.03, { b: 0.002 });
  B.box(0.014, 0.032, 0.042, M.panel, 0.066, 0.032, 0.048, { b: 0.003 });
  B.box(0.01, 0.014, 0.17, M.dark, -0.061, 0.045, -0.09, { b: 0.001 }); // 拉机柄导槽
  r.handle = new THREE.Group();
  r.handle.position.set(-0.072, 0.045, -0.14);
  B.box(0.032, 0.02, 0.028, M.accent, 0, 0, 0, { b: 0.004, p: r.handle });
  B.box(0.012, 0.024, 0.032, M.grip, -0.014, 0, 0, { b: 0.003, p: r.handle });
  g.add(r.handle);

  // 升级版重型全息瞄具（双层防滚护架 + 侧旋钮 + 蓝绿镀膜视窗）
  B.box(0.056, 0.026, 0.096, M.poly, 0, 0.109, 0.015, { b: 0.003 });
  B.box(0.062, 0.012, 0.088, M.gunmetal, 0, 0.102, 0.015, { b: 0.002 });
  for (const sx of [-1, 1]) {
    B.box(0.008, 0.062, 0.076, M.metal, sx * 0.03, 0.152, 0.015, { b: 0.002 });
    B.box(0.004, 0.054, 0.066, M.black, sx * 0.025, 0.152, 0.015, { b: 0.001 });
  }
  B.box(0.068, 0.01, 0.08, M.metal, 0, 0.186, 0.015, { b: 0.0025 });
  B.cylX(0.009, 0.014, M.steel, 0.038, 0.125, 0.028, { seg: 10 }); // 侧边亮度调节轮
  B.add(new THREE.PlaneGeometry(0.048, 0.054), M.lens, 0, 0.154, -0.014);
  const ret = B.add(new THREE.PlaneGeometry(0.017, 0.017), new THREE.MeshBasicMaterial({ map: holoReticle(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 0, 0.155, -0.012);
  ret.renderOrder = 5;

  // 带遮光罩的战术 HUD 弹药屏
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 64;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  B.box(0.068, 0.04, 0.016, M.poly, 0, 0.098, 0.2, { rx: -0.9, b: 0.003 });
  B.box(0.064, 0.006, 0.022, M.metal, 0, 0.114, 0.194, { rx: -0.9, b: 0.001 }); // 遮光檐
  B.add(new THREE.PlaneGeometry(0.054, 0.028), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), 0, 0.104, 0.207, -0.9);
  r.ammoScreen = { canvas, tex };

  // 护木 + 散热百叶 + 顶部激光指示盒 + 液压缓冲双杆 + 枪管散热鳍片 + 三腔箱式制退器
  B.box(0.106, 0.106, 0.35, M.poly, 0, 0.01, -0.39, { b: 0.01 });
  B.box(0.112, 0.034, 0.31, M.gunmetal, 0, 0.046, -0.39, { b: 0.005 });
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 5; i++) B.box(0.005, 0.032, 0.038, M.dark, sx * 0.054, 0.012, -0.26 - i * 0.056, { b: 0.001 });
    // 外置重型液压反后坐缓冲杆
    B.cylZ(0.009, 0.36, M.chrome, sx * 0.042, -0.024, -0.74, { seg: 10 });
    B.cylZ(0.013, 0.14, M.gunmetal, sx * 0.042, -0.024, -0.62, { seg: 10 });
  }
  B.rail(0.31, 0.064, -0.39, M.metal, { w: 0.034 });
  // 侧面战术测距模块
  B.box(0.022, 0.028, 0.085, M.black, 0.062, 0.038, -0.44, { b: 0.003 });
  B.cylZ(0.006, 0.01, M.redMark, 0.062, 0.038, -0.486, { seg: 8 });
  // 重型炮管 + 散热鳍片环 + 导气箍
  B.cylZ(0.027, 0.48, barrelMat, 0, 0.02, -0.79, { seg: 16 });
  for (let i = 0; i < 6; i++) B.cylZ(0.033, 0.008, M.gunmetal, 0, 0.02, -0.66 - i * 0.024, { seg: 14 });
  B.box(0.058, 0.056, 0.055, M.metal, 0, 0.032, -0.62, { b: 0.005 });
  B.cylZ(0.033, 0.022, M.accent, 0, 0.02, -0.955, { seg: 16 });
  // 三腔重型制退器
  B.box(0.078, 0.072, 0.16, M.metal, 0, 0.02, -1.055, { b: 0.009 });
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) B.box(0.006, 0.038, 0.026, M.dark, sx * 0.039, 0.02, -1.0 - i * 0.042, { b: 0.001 });
  B.cylZ(0.02, 0.006, M.dark, 0, 0.02, -1.136, { seg: 14 });

  // 握把、扳机、重型枪托、前握把、弹匣井
  B.box(0.048, 0.13, 0.068, M.grip, 0, -0.12, 0.135, { rx: 0.3, b: 0.008 });
  B.box(0.014, 0.008, 0.09, M.metal, 0, -0.104, 0.065, { b: 0.002 });
  B.box(0.014, 0.042, 0.008, M.metal, 0, -0.088, 0.024, { b: 0.002 });
  B.box(0.006, 0.028, 0.008, M.accent, 0, -0.086, 0.06, { rx: 0.2, b: 0.001 });
  B.cylZ(0.022, 0.16, M.metal, 0, 0.02, 0.3);
  B.box(0.064, 0.115, 0.21, M.poly, 0, -0.005, 0.4, { b: 0.01 });
  B.box(0.058, 0.028, 0.13, M.gunmetal, 0, 0.062, 0.39, { b: 0.006 });
  B.box(0.068, 0.135, 0.028, M.rubber, 0, -0.01, 0.514, { b: 0.006 });
  B.cylY(0.022, 0.105, M.grip, 0, -0.092, -0.38, { r1: 0.02, seg: 12 });
  B.box(0.094, 0.056, 0.145, M.metal, 0, -0.068, -0.03, { b: 0.005 });

  // 双排重型弹匣（带侧面余弹窗与大口径高爆弹头）
  const mag = new THREE.Group();
  B.box(0.074, 0.145, 0.124, M.panel, 0, -0.07, 0, { b: 0.006, p: mag });
  B.box(0.074, 0.122, 0.118, M.panel, 0, -0.18, -0.014, { rx: 0.18, b: 0.006, p: mag });
  B.box(0.084, 0.024, 0.134, M.rubber, 0, -0.246, -0.03, { rx: 0.18, b: 0.005, p: mag });
  for (const sx of [-1, 1]) {
    B.box(0.004, 0.18, 0.02, M.accent, sx * 0.038, -0.11, 0.032, { rx: 0.08, b: 0.001, p: mag });
    B.box(0.004, 0.11, 0.024, M.magWindow, sx * 0.038, -0.11, -0.012, { rx: 0.06, b: 0.001, p: mag });
  }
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
  r.muzzle.position.set(0, 0.02, -1.14);
  g.add(r.muzzle);
  return r;
}

// ———————————————————— AKM：冲压铆钉机匣、层压木护木/枪托、通条、胶木香蕉弹匣、斜切制退器 ————————————————————
function buildAK() {
  const M = gunMats();
  const g = new THREE.Group();
  const B = new Builder(g);
  const r = base(g);

  // 冲压钢机匣 + 顶部 6 道冲压凸筋防尘盖 + 尾部解脱按钮 + 铆钉阵列 + 弹匣井冲压凹槽
  B.box(0.048, 0.072, 0.335, M.gunmetal, 0, 0, -0.035, { b: 0.003 });
  B.prof([[-0.142, 0.034], [0.128, 0.034], [0.134, 0.045], [0.114, 0.058], [-0.142, 0.058]], 0.045, M.gunmetal2, { b: 0.0025 });
  for (let i = 0; i < 6; i++) B.box(0.047, 0.004, 0.007, M.steel, 0, 0.0585, -0.09 + i * 0.034, { b: 0.001 });
  B.box(0.016, 0.014, 0.016, M.steel, 0, 0.032, 0.135, { b: 0.002 }); // 防尘盖解脱钮
  // 冲压机匣铆钉（前后耳轴 + 扳机组轴销）
  for (const [yy, zz] of [[0.018, -0.16], [-0.014, -0.165], [0.018, -0.135], [-0.016, 0.008], [-0.016, 0.048], [0.016, 0.105], [-0.014, 0.105]]) {
    B.pin(0.0032, 0.052, M.steel, 0, yy, zz);
  }
  // 经典弹匣井上方椭圆冲压凹槽 + 左侧苏系燕尾槽轨（第一人称左侧极有辨识度）
  for (const sx of [-1, 1]) B.box(0.0025, 0.014, 0.038, M.dark, sx * 0.0242, -0.022, -0.032, { b: 0.001 });
  B.box(0.006, 0.022, 0.11, M.steel, -0.0265, 0.006, 0.005, { b: 0.0015 });
  B.box(0.004, 0.01, 0.105, M.dark, -0.0285, 0.006, 0.005, { b: 0.0005 });

  // 表尺座 + 弧形表尺板 + 游标滑块
  B.box(0.036, 0.032, 0.058, M.gunmetal, 0, 0.042, -0.222, { b: 0.0025 });
  B.box(0.022, 0.007, 0.06, M.steel, 0, 0.06, -0.23, { b: 0.0015 });
  B.box(0.026, 0.01, 0.014, M.gunmetal2, 0, 0.062, -0.215, { b: 0.0015 }); // 表尺游标
  for (const sx of [-1, 1]) B.box(0.0045, 0.009, 0.007, M.steel, sx * 0.0065, 0.0665, -0.203, { b: 0.001 }); // 照门缺口

  // 层压木质上/下护木 + 掌膨突 + 散热槽 + 前后护木金属箍 + 枪背带环
  B.box(0.038, 0.032, 0.162, M.wood, 0, 0.052, -0.33, { b: 0.01 });
  B.cylZ(0.0115, 0.11, M.gunmetal, 0, 0.052, -0.46, { seg: 12 }); // 导气管
  B.box(0.06, 0.062, 0.205, M.wood, 0, -0.006, -0.342, { b: 0.013 });
  // 掌膨突（AKM 标志性侧面弧鼓）+ 散热槽
  for (const sx of [-1, 1]) {
    B.box(0.008, 0.034, 0.14, M.wood, sx * 0.029, -0.006, -0.34, { b: 0.005 });
    for (const zz of [-0.30, -0.355, -0.40]) B.box(0.003, 0.014, 0.032, M.dark, sx * 0.031, 0.016, zz, { b: 0.001 });
  }
  B.box(0.054, 0.016, 0.02, M.steel, 0, -0.004, -0.236, { b: 0.002 }); // 后护木箍
  B.box(0.054, 0.044, 0.022, M.gunmetal, 0, 0.004, -0.445, { b: 0.003 }); // 前护木箍
  B.add(new THREE.TorusGeometry(0.01, 0.0025, 6, 12), M.steel, -0.031, -0.012, -0.445, 0, Math.PI / 2, 0); // 前背带环

  // 枪管 + 枪管下方银钢通条（AK 灵魂细节）+ 45°导气箍 + 带风偏鼓准星座 + 斜切制退器
  B.cylZ(0.011, 0.45, M.steel, 0, 0, -0.465, { seg: 14 });
  B.cylZ(0.0034, 0.34, M.chrome, 0, -0.022, -0.48, { seg: 8 }); // 通条
  B.cylZ(0.005, 0.014, M.steel, 0, -0.022, -0.648, { seg: 8 }); // 通条头
  B.prof([[-0.49, -0.015], [-0.525, -0.015], [-0.54, 0.064], [-0.505, 0.064]], 0.028, M.gunmetal, { b: 0.003 }); // 45度导气箍
  B.box(0.026, 0.052, 0.038, M.gunmetal, 0, 0.012, -0.605, { b: 0.003 });
  B.cylX(0.007, 0.028, M.steel, 0, 0.04, -0.605, { seg: 10 }); // 风偏调节鼓
  for (const sx of [-1, 1]) B.box(0.004, 0.042, 0.013, M.gunmetal, sx * 0.0115, 0.053, -0.605, { b: 0.001 });
  B.cylY(0.0018, 0.034, M.steel, 0, 0.051, -0.605, { seg: 6 });
  B.box(0.0028, 0.0028, 0.0028, M.tritium, 0, 0.068, -0.605, { b: 0.0005 }); // 准星荧光微点
  B.cylZ(0.0138, 0.048, M.steel, 0, 0, -0.682, { seg: 14 });
  B.box(0.026, 0.012, 0.032, M.steel, 0, -0.012, -0.7, { rx: 0.52, b: 0.002 });
  B.cylZ(0.0085, 0.004, M.dark, 0, 0, -0.706, { seg: 10 }); // 膛口黑洞

  // 抛壳窗 + 亮钢枪机框 + 钩形右侧拉机柄 + 大型冲压快慢机拨片
  B.box(0.004, 0.024, 0.088, M.dark, 0.0245, 0.018, -0.042, { b: 0.0005 });
  r.bolt = B.box(0.006, 0.017, 0.076, M.chrome, 0.0245, 0.018, -0.05, { b: 0.0015 });
  r.handle = new THREE.Group();
  r.handle.position.set(0.026, 0.02, -0.1);
  B.box(0.024, 0.011, 0.014, M.chrome, 0.012, 0, 0, { b: 0.003, p: r.handle });
  B.box(0.008, 0.016, 0.012, M.chrome, 0.024, 0.004, 0, { b: 0.002, p: r.handle }); // 向上弯钩
  g.add(r.handle);
  r.handleReciprocates = true;
  // 大块快慢机拨片 + 旋转枢轴 + 定位槽
  B.box(0.004, 0.017, 0.115, M.steel, 0.0262, 0.01, 0.025, { b: 0.0015 });
  B.cylX(0.007, 0.006, M.gunmetal, 0.027, 0.01, 0.072, { seg: 10 });
  B.box(0.008, 0.006, 0.016, M.steel, 0.0285, 0.004, -0.025, { b: 0.001 }); // 拨耳

  // 扳机护圈 + 扳机 + 弹匣卡笋桨片 + 滚花棕色握把
  B.box(0.01, 0.0045, 0.078, M.gunmetal, 0, -0.071, 0.03, { b: 0.001 });
  B.box(0.01, 0.036, 0.005, M.gunmetal, 0, -0.055, -0.007, { b: 0.001 });
  B.box(0.014, 0.024, 0.006, M.steel, 0, -0.052, -0.012, { rx: 0.2, b: 0.001 }); // 弹匣卡笋
  B.box(0.006, 0.024, 0.006, M.steel, 0, -0.048, 0.025, { rx: -0.32, b: 0.001 });
  B.prof([[0.055, -0.035], [0.102, -0.035], [0.152, -0.142], [0.103, -0.148]], 0.033, M.gripBrown, { b: 0.005 });
  B.box(0.034, 0.01, 0.046, M.gunmetal, 0, -0.038, 0.08, { b: 0.002 }); // 握把金属箍

  // 层压木质枪托（下垂造型 + 上下连接耳片 + 螺丝 + 钢底板 + 背带环）
  r.stock = new THREE.Group();
  B.prof([[0.12, 0.03], [0.5, -0.008], [0.528, -0.018], [0.528, -0.138], [0.5, -0.143], [0.3, -0.092], [0.12, -0.035]], 0.044, M.wood, { p: r.stock, b: 0.005 });
  B.box(0.022, 0.006, 0.055, M.steel, 0, 0.027, 0.155, { b: 0.001, p: r.stock }); // 上连接耳
  B.box(0.046, 0.132, 0.01, M.gunmetal, 0, -0.078, 0.532, { b: 0.0025, p: r.stock });
  B.add(new THREE.TorusGeometry(0.01, 0.0025, 6, 12), M.steel, 0, -0.138, 0.46, 0, Math.PI / 2, 0, r.stock);
  g.add(r.stock);

  // 胶木（Bakelite）香蕉弹匣 + 加强肋 + 钢托底板
  const mm = B.curvedMag(0.25, 0.72, 0.072, 0.031, M.bakelite, { ribs: M.bakelite, round: 0.0055, plate: M.gunmetal });
  B.box(0.042, 0.022, 0.074, M.gunmetal, 0, -0.04, -0.03, { b: 0.0025 }); // 弹匣井口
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
  r.muzzle.position.set(0, 0, -0.708);
  g.add(r.muzzle);
  return r;
}

// ———————————————————— M4A1 改装：BF3/BF4 战术卡宾（上下机匣分解销、防尘盖、空仓拍片、M-LOK 护木、PMAG 余弹窗）————————————————————
function buildAR() {
  const M = gunMats();
  const g = new THREE.Group();
  const B = new Builder(g);
  const r = base(g);

  // 下机匣 + 扩口弹匣井 + 前后分解销 + 左侧空仓挂机拍片 + 右侧弹匣释放钮 + 快慢机拨片
  B.prof([[-0.088, 0.0], [0.122, 0.0], [0.128, -0.028], [0.075, -0.052], [-0.02, -0.052], [-0.088, -0.036]], 0.047, M.black, { b: 0.0025 });
  B.box(0.052, 0.036, 0.082, M.black, 0, -0.062, -0.04, { b: 0.003 });
  B.box(0.056, 0.009, 0.086, M.gunmetal, 0, -0.078, -0.04, { b: 0.002 }); // 弹匣井扩口裙边
  // 前后分解销 + 扳机销钉
  for (const [yy, zz, rad] of [[-0.01, -0.075, 0.0045], [-0.008, 0.105, 0.0045], [-0.032, 0.012, 0.0026], [-0.032, 0.035, 0.0026]]) {
    B.pin(rad, 0.052, M.steel, 0, yy, zz);
  }
  // 左侧空仓挂机释放拍片（Bolt Catch，第一人称超级显眼）
  B.box(0.005, 0.024, 0.016, M.steel, -0.025, -0.01, -0.028, { b: 0.001 });
  // 右侧弹匣释放钮（带防滑横纹）
  B.box(0.005, 0.012, 0.018, M.steel, 0.0255, -0.022, -0.022, { b: 0.0012 });
  // 双侧快慢机拨片 + 红/白发射模式点
  for (const sx of [-1, 1]) {
    B.cylX(0.0055, 0.006, M.steel, sx * 0.0255, -0.012, 0.07, { seg: 10 });
    B.box(0.005, 0.006, 0.022, M.gunmetal2, sx * 0.027, -0.012, 0.062, { b: 0.001 });
  }
  B.box(0.002, 0.0035, 0.0035, M.redMark, -0.0245, -0.001, 0.07, { b: 0.0005 });
  B.box(0.002, 0.0035, 0.0035, M.whiteMark, -0.0245, -0.012, 0.082, { b: 0.0005 });

  // 上机匣 + 顶部全长导轨 + 抛壳窗 + 打开向下的防尘盖 + 亮钢枪机 + 立体偏转器 + 助推器
  B.box(0.045, 0.046, 0.274, M.black, 0, 0.023, -0.005, { b: 0.0035 });
  B.rail(0.274, 0.046, -0.005, M.black);
  B.box(0.004, 0.021, 0.066, M.dark, 0.0228, 0.022, 0.02, { b: 0.0005 });
  r.bolt = new THREE.Group();
  r.bolt.position.set(0.0222, 0.022, 0.02);
  B.box(0.004, 0.015, 0.056, M.chrome, 0, 0, 0, { b: 0.001, p: r.bolt });
  for (const zz of [-0.012, -0.002]) B.cylX(0.0022, 0.005, M.dark, 0.001, 0, zz, { seg: 6, p: r.bolt }); // 枪机泄气孔
  g.add(r.bolt);
  // 向下翻开的防尘盖（Dust Cover，AR 步枪标志细节）
  B.box(0.003, 0.016, 0.068, M.gunmetal, 0.0255, 0.004, 0.02, { rz: -0.25, b: 0.0008 });
  // 弹壳偏转器 + 带按钮助推器
  B.prof([[0.052, 0.02], [0.072, 0.02], [0.064, 0.044], [0.052, 0.04]], 0.014, M.black, { x: 0.026, b: 0.002 });
  B.cylZ(0.007, 0.032, M.black, 0.027, 0.03, 0.088, { seg: 12 });
  B.cylZ(0.009, 0.008, M.steel, 0.027, 0.03, 0.106, { seg: 12 });

  // T 形拉机柄（带左侧解锁卡笋）
  r.handle = new THREE.Group();
  r.handle.position.set(0, 0.036, 0.135);
  B.box(0.013, 0.01, 0.032, M.gunmetal, 0, 0, 0, { b: 0.002, p: r.handle });
  B.box(0.054, 0.01, 0.013, M.black, 0, 0, 0.016, { b: 0.003, p: r.handle });
  B.box(0.014, 0.011, 0.012, M.steel, -0.024, 0, 0.01, { b: 0.002, p: r.handle }); // 解锁卡笋
  g.add(r.handle);

  // 长 M-LOK 护木（沙色八角形）+ 枪管螺母 + 不锈钢导气管 + 低矮导气箍 + 侧导轨片 + QD 挂环
  B.cylZ(0.028, 0.028, M.black, 0, 0.018, -0.145, { seg: 12 }); // 枪管固定螺母
  const hg = B.add(new THREE.CylinderGeometry(0.034, 0.034, 0.39, 8), M.fde, 0, 0.018, -0.338, Math.PI / 2, 0, 0);
  hg.rotation.set(Math.PI / 2, Math.PI / 8, 0);
  B.cylZ(0.004, 0.36, M.chrome, 0, 0.037, -0.33, { seg: 8 }); // 内部隐约可见的导气管
  B.box(0.022, 0.036, 0.032, M.gunmetal, 0, 0.024, -0.495, { b: 0.003 }); // 前端低矮导气箍
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 5; i++) B.box(0.004, 0.009, 0.038, M.dark, sx * 0.0322, 0.018, -0.195 - i * 0.066, { b: 0.0008 });
    // 上斜45度散热槽
    for (let i = 0; i < 4; i++) B.box(0.004, 0.007, 0.03, M.dark, sx * 0.023, 0.041, -0.22 - i * 0.072, { rz: sx * 0.78, b: 0.0008 });
  }
  for (let i = 0; i < 4; i++) B.box(0.009, 0.004, 0.036, M.dark, 0, -0.0148, -0.23 - i * 0.07, { b: 0.0008 });
  // 前端右侧小段战术导轨片 + 左侧 QD 枪带环
  B.box(0.006, 0.016, 0.075, M.black, 0.035, 0.018, -0.45, { b: 0.0015 });
  B.cylX(0.007, 0.008, M.steel, -0.034, 0.018, -0.21, { seg: 10 });
  B.add(new THREE.TorusGeometry(0.01, 0.0022, 6, 12), M.steel, -0.04, 0.01, -0.21, 0, Math.PI / 2, 0);
  B.rail(0.39, 0.046, -0.338, M.black);

  // 枪管 + 鸟笼消焰器（放入独立 Group，装枪口配件时整体隐藏）
  B.cylZ(0.0098, 0.105, M.steel, 0, 0.018, -0.582, { seg: 14 });
  const fh = new THREE.Group();
  B.cylZ(0.0115, 0.052, M.black, 0, 0.018, -0.656, { seg: 14, p: fh });
  B.cylZ(0.008, 0.004, M.dark, 0, 0.018, -0.683, { seg: 10, p: fh });
  for (let i = 0; i < 4; i++) B.box(0.004, 0.003, 0.032, M.dark, Math.cos(i * Math.PI / 2) * 0.011, 0.018 + Math.sin(i * Math.PI / 2) * 0.011, -0.66, { b: 0.0005, p: fh });
  g.add(fh);
  r.flashHider = fh;

  // 折叠机械瞄具（镂空环形觇孔 + 荧光绿准星尖，装光学瞄具后自动折倒）
  const rear = new THREE.Group(); rear.position.set(0, 0.058, 0.1);
  B.box(0.023, 0.008, 0.026, M.black, 0, 0.003, 0, { b: 0.001, p: rear });
  for (const sx of [-1, 1]) B.box(0.0035, 0.026, 0.008, M.black, sx * 0.0105, 0.018, 0, { b: 0.0008, p: rear });
  B.add(new THREE.TorusGeometry(0.0075, 0.002, 6, 16), M.black, 0, 0.028, 0, 0, 0, 0, rear);
  g.add(rear);
  const front = new THREE.Group(); front.position.set(0, 0.058, -0.5);
  B.box(0.021, 0.008, 0.022, M.black, 0, 0.003, 0, { b: 0.001, p: front });
  for (const sx of [-1, 1]) B.box(0.003, 0.025, 0.008, M.black, sx * 0.0095, 0.019, 0, { b: 0.0008, p: front });
  B.box(0.0024, 0.012, 0.003, M.black, 0, 0.022, 0, { b: 0.0004, p: front });
  B.box(0.0024, 0.0024, 0.0024, M.tritium, 0, 0.028, 0, { b: 0.0004, p: front });
  g.add(front);
  r.buis = [rear, front];

  // 缓冲管 + 城堡锁紧螺母 + CTR 伸缩枪托（沙色，带三角形框架与底部锁紧杆）
  B.cylZ(0.021, 0.016, M.gunmetal, 0, 0.02, 0.132, { seg: 12 }); // 城堡螺母
  B.cylZ(0.0165, 0.22, M.black, 0, 0.02, 0.24, { seg: 14 });
  r.stock = new THREE.Group();
  B.prof([[0.22, 0.047], [0.385, 0.052], [0.4, 0.042], [0.4, -0.088], [0.372, -0.088], [0.292, -0.032], [0.22, -0.012]], 0.046, M.fde, { p: r.stock, b: 0.004 });
  B.box(0.049, 0.024, 0.075, M.fdeDark, 0, -0.015, 0.32, { b: 0.003, p: r.stock }); // 托下加强块
  B.box(0.016, 0.014, 0.06, M.black, 0, -0.04, 0.305, { rx: 0.38, b: 0.002, p: r.stock }); // 伸缩锁拨杆
  B.box(0.049, 0.14, 0.014, M.rubber, 0, -0.02, 0.406, { b: 0.0035, p: r.stock });
  g.add(r.stock);

  // 滚花沙色人体工学握把 + 扳机护圈 + 弯扳机
  B.prof([[0.055, -0.045], [0.102, -0.045], [0.158, -0.142], [0.112, -0.149], [0.09, -0.1]], 0.033, M.fdeGrip, { b: 0.0045 });
  B.box(0.034, 0.008, 0.048, M.black, 0, -0.148, 0.135, { rx: -0.15, b: 0.002 }); // 握把底盖
  B.box(0.013, 0.0045, 0.072, M.black, 0, -0.076, 0.02, { b: 0.001 });
  B.box(0.005, 0.021, 0.005, M.steel, 0, -0.058, 0.015, { rx: -0.25, b: 0.001 });

  // PMAG 聚合物弹匣（带横纹防滑 + 侧边透明余弹窗内露黄铜弹壳）
  const mm = B.curvedMag(0.19, 0.26, 0.064, 0.027, M.magPoly, { round: 0.0048, roundTip: M.copper, plate: M.rubber });
  for (let i = 0; i < 4; i++) B.box(0.0295, 0.004, 0.054, M.grip, 0, -0.085 - i * 0.014, -i * 0.0018, { rx: 0.1, b: 0.0008, p: mm.grp });
  for (const sx of [-1, 1]) {
    B.box(0.003, 0.062, 0.015, M.magWindow, sx * 0.014, -0.135, -0.012, { rx: 0.14, b: 0.0005, p: mm.grp });
    for (let i = 0; i < 4; i++) B.cylZ(0.004, 0.012, M.brass, sx * 0.0125, -0.112 - i * 0.013, -0.01 - i * 0.0015, { seg: 6, p: mm.grp });
  }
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
  r.muzzle.position.set(0, 0.018, -0.684);
  g.add(r.muzzle);
  return r;
}

// ———————————————————— MP5：德系冲压机匣、爪式凸耳、前置导槽拉机柄、鼓形照门、SEF 红白标、A3 伸缩托 ————————————————————
function buildSMG() {
  const M = gunMats();
  const g = new THREE.Group();
  const B = new Builder(g);
  const r = base(g);

  // 冲压圆筒上机匣 + 下半包边 + 顶部 4 处爪式瞄具座凸耳
  B.cylZ(0.0265, 0.275, M.black, 0, 0.018, 0.005, { seg: 16 });
  B.box(0.049, 0.032, 0.265, M.black, 0, -0.003, 0.005, { b: 0.004 });
  for (const sx of [-1, 1]) for (const zz of [-0.055, 0.045]) B.box(0.005, 0.006, 0.016, M.gunmetal, sx * 0.023, 0.036, zz, { b: 0.001 });
  // 前置拉机柄管 + 左侧导槽与前端 45° 锁定缺口 + HK 拍柄
  B.cylZ(0.0115, 0.245, M.gunmetal, 0, 0.05, -0.25, { seg: 14 });
  B.cylZ(0.013, 0.014, M.steel, 0, 0.05, -0.372, { seg: 12 });
  B.box(0.003, 0.008, 0.115, M.dark, -0.0115, 0.05, -0.265, { b: 0.0005 }); // 拉机柄导槽
  B.box(0.003, 0.012, 0.012, M.dark, -0.0115, 0.057, -0.215, { b: 0.0005 }); // 锁定缺口
  r.handle = new THREE.Group();
  r.handle.position.set(-0.012, 0.05, -0.31);
  B.box(0.026, 0.007, 0.012, M.steel, -0.012, 0, 0, { rz: -0.35, b: 0.002, p: r.handle });
  B.cylX(0.0065, 0.018, M.grip, -0.028, 0.005, 0, { seg: 10, p: r.handle }); // 橡胶手柄头
  g.add(r.handle);

  // 经典热带防滑护木（带两侧纵向防滑棱条 + 前端金属分解插销）
  B.prof([[-0.13, 0.032], [-0.33, 0.027], [-0.348, 0.015], [-0.348, -0.03], [-0.33, -0.038], [-0.13, -0.044]], 0.05, M.poly, { b: 0.007 });
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) B.box(0.003, 0.032, 0.007, M.grip, sx * 0.0255, -0.006, -0.17 - i * 0.045, { b: 0.0008 });
    B.box(0.003, 0.005, 0.16, M.dark, sx * 0.0255, 0.014, -0.24, { b: 0.0005 });
  }
  B.pin(0.004, 0.054, M.steel, 0, 0.012, -0.328); // 护木前插销

  // 枪管 + 三凸耳（3-lug）+ 环形准星罩 + 荧光准星尖
  B.cylZ(0.0098, 0.095, M.steel, 0, 0.018, -0.39, { seg: 14 });
  for (let i = 0; i < 3; i++) {
    const a = i * (Math.PI * 2 / 3);
    B.box(0.005, 0.006, 0.012, M.steel, Math.cos(a) * 0.011, 0.018 + Math.sin(a) * 0.011, -0.422, { rz: a, b: 0.001 });
  }
  B.cylZ(0.007, 0.004, M.dark, 0, 0.018, -0.438, { seg: 10 });
  B.box(0.022, 0.042, 0.022, M.black, 0, 0.045, -0.36, { b: 0.0025 });
  B.add(new THREE.TorusGeometry(0.014, 0.0028, 6, 18), M.black, 0, 0.068, -0.36);
  B.box(0.0022, 0.012, 0.0024, M.black, 0, 0.061, -0.36, { b: 0.0004 });
  B.box(0.0024, 0.0024, 0.0024, M.tritium, 0, 0.0675, -0.36, { b: 0.0004 });

  // 经典鼓形旋转照门（外圈齿纹 + 镂空觇孔）
  B.box(0.026, 0.015, 0.03, M.black, 0, 0.05, 0.11, { b: 0.002 });
  for (const sx of [-1, 1]) B.box(0.005, 0.02, 0.022, M.gunmetal, sx * 0.0102, 0.065, 0.11, { b: 0.0015 });
  B.add(new THREE.TorusGeometry(0.0076, 0.0023, 6, 16), M.steel, 0, 0.068, 0.11);

  // 抛壳窗 + 亮钢枪机
  B.box(0.003, 0.019, 0.054, M.dark, 0.0258, 0.02, -0.03, { b: 0.0005 });
  r.bolt = B.box(0.005, 0.013, 0.044, M.chrome, 0.0256, 0.02, -0.03, { b: 0.001 });

  // 弹匣井 + 桨式弹匣卡笋 + 弯曲钢弹匣
  B.box(0.034, 0.034, 0.06, M.gunmetal, 0, -0.03, -0.05, { b: 0.003 });
  B.box(0.012, 0.026, 0.008, M.steel, 0, -0.042, -0.014, { rx: 0.2, b: 0.001 }); // 桨式卡笋
  const mm = B.curvedMag(0.2, 0.62, 0.041, 0.023, M.gunmetal, { ribs: M.steel, round: 0.0045, plate: M.black });
  g.add(mm.grp);

  // SEF 聚合物下机匣 + 红/白快慢机标志点 + 滚花握把
  B.box(0.042, 0.02, 0.135, M.poly, 0, -0.026, 0.065, { b: 0.003 });
  B.pin(0.004, 0.05, M.steel, 0, -0.015, 0.12); // 后分解销
  B.box(0.014, 0.006, 0.088, M.poly, 0, -0.079, 0.035, { b: 0.002 });
  B.box(0.014, 0.052, 0.008, M.poly, 0, -0.055, -0.006, { b: 0.002 });
  B.box(0.005, 0.021, 0.005, M.steel, 0, -0.05, 0.03, { rx: -0.25, b: 0.001 });
  B.prof([[0.06, -0.03], [0.11, -0.03], [0.15, -0.132], [0.105, -0.139]], 0.032, M.grip, { b: 0.0045 });
  // 快慢机拨片 + 红/白指示点（MP5 SEF 下机匣灵魂细节）
  B.box(0.005, 0.014, 0.018, M.steel, -0.022, -0.022, 0.082, { b: 0.001 });
  B.box(0.002, 0.0035, 0.0035, M.redMark, -0.0218, -0.014, 0.074, { b: 0.0005 });
  B.box(0.002, 0.0035, 0.0035, M.whiteMark, -0.0218, -0.022, 0.068, { b: 0.0005 });

  // A3 双导杆伸缩枪托（带导杆锁槽 + 后托盖 + 弧形防滑橡胶垫）
  r.stock = new THREE.Group();
  B.cylZ(0.026, 0.022, M.gunmetal, 0, 0.016, 0.145, { seg: 14, p: r.stock }); // 尾盖
  for (const sx of [-1, 1]) {
    B.cylZ(0.005, 0.21, M.steel, sx * 0.02, 0.012, 0.245, { seg: 8, p: r.stock });
    B.cylZ(0.005, 0.21, M.steel, sx * 0.02, -0.022, 0.245, { seg: 8, p: r.stock });
  }
  B.box(0.052, 0.115, 0.015, M.gunmetal, 0, -0.012, 0.348, { b: 0.003, p: r.stock });
  B.box(0.054, 0.118, 0.012, M.rubber, 0, -0.012, 0.36, { b: 0.0035, p: r.stock });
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
  r.muzzle.position.set(0, 0.018, -0.438);
  g.add(r.muzzle);
  return r;
}

// ———————————————————— G17：前/后防滑锯齿套筒、亮钢闭锁块、荧光三点夜光机瞄、战术下导轨、指槽滚花握把 ————————————————————
function buildPistol() {
  const M = gunMats();
  const g = new THREE.Group();
  const B = new Builder(g);
  const r = base(g);
  const slide = new THREE.Group();
  g.add(slide);

  // 方正发黑金属套筒 + 前后双组精密锯齿防滑纹
  B.prof([[-0.106, 0.02], [0.076, 0.02], [0.081, 0.028], [0.081, 0.052], [-0.098, 0.052], [-0.106, 0.045]], 0.027, M.gunmetal, { p: slide, b: 0.0022 });
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 7; i++) B.box(0.0014, 0.023, 0.0028, M.dark, sx * 0.0136, 0.036, 0.038 + i * 0.0055, { b: 0.0003, p: slide });
    for (let i = 0; i < 4; i++) B.box(0.0014, 0.021, 0.0028, M.dark, sx * 0.0136, 0.036, -0.084 + i * 0.0055, { b: 0.0003, p: slide });
  }
  // 顶部抛壳窗露出银钢色枪管闭锁块 + 右侧抽壳钩
  B.box(0.018, 0.005, 0.034, M.dark, 0.002, 0.0515, -0.022, { b: 0.0005, p: slide });
  B.box(0.016, 0.006, 0.03, M.chrome, 0.001, 0.0518, -0.022, { b: 0.001, p: slide });
  B.box(0.003, 0.005, 0.02, M.steel, 0.0138, 0.044, -0.005, { b: 0.0006, p: slide }); // 抽壳钩
  // 枪管膛口 + 复进簧导杆头
  B.cylZ(0.0078, 0.01, M.steel, 0, 0.037, -0.107, { seg: 12, p: slide });
  B.cylZ(0.0055, 0.006, M.dark, 0, 0.037, -0.111, { seg: 10, p: slide });
  B.cylZ(0.004, 0.006, M.chrome, 0, 0.025, -0.105, { seg: 8, p: slide }); // 复进簧导杆
  // 三点荧光绿夜光机瞄（后缺口两点 + 前准星一点）
  for (const sx of [-1, 1]) {
    B.box(0.007, 0.008, 0.008, M.black, sx * 0.0065, 0.0565, 0.068, { b: 0.001, p: slide });
    B.box(0.0024, 0.0024, 0.0015, M.tritium, sx * 0.0062, 0.0575, 0.0725, { b: 0.0003, p: slide });
  }
  B.box(0.0042, 0.0075, 0.0065, M.black, 0, 0.0555, -0.092, { b: 0.0008, p: slide });
  B.box(0.0024, 0.0024, 0.0015, M.tritium, 0, 0.057, -0.0885, { b: 0.0003, p: slide });

  // 聚合物套筒座 + 前端战术导轨槽 + 分解锁片 + 左侧空仓挂机解脱杆 + 弹匣释放钮
  B.prof([[-0.102, 0.02], [0.04, 0.02], [0.055, 0.01], [0.035, 0.0], [-0.096, 0.001], [-0.102, 0.008]], 0.025, M.poly, { b: 0.0022 });
  for (const zz of [-0.082, -0.068]) B.box(0.026, 0.004, 0.005, M.dark, 0, 0.002, zz, { b: 0.0005 }); // 下导轨横槽
  B.pin(0.0025, 0.028, M.steel, 0, 0.012, -0.015);
  B.box(0.028, 0.006, 0.008, M.steel, 0, 0.012, -0.04, { b: 0.001 }); // 分解锁片
  B.box(0.003, 0.007, 0.022, M.steel, -0.014, 0.017, 0.002, { b: 0.0008 }); // 左侧空仓挂机解脱杆
  B.box(0.004, 0.01, 0.009, M.steel, -0.015, -0.01, 0.016, { b: 0.001 }); // 弹匣释放钮

  // 扳机护圈 + Glock 中置保险舌扳机
  B.box(0.013, 0.0045, 0.052, M.poly, 0, -0.022, -0.012, { b: 0.001 });
  B.box(0.013, 0.024, 0.005, M.poly, 0, -0.01, -0.038, { b: 0.001 });
  B.box(0.0055, 0.019, 0.0055, M.black, 0, -0.008, -0.012, { rx: -0.22, b: 0.001 });
  B.box(0.002, 0.012, 0.004, M.steel, 0, -0.009, -0.0145, { rx: -0.22, b: 0.0004 }); // 中置保险舌

  // 握把（滚花防滑纹 + 前方指槽 + 扩口底裙）
  B.prof([[-0.005, 0.003], [0.048, 0.005], [0.078, -0.095], [0.026, -0.102]], 0.031, M.poly, { b: 0.0035 });
  for (const sx of [-1, 1]) B.box(0.002, 0.056, 0.032, M.grip, sx * 0.0155, -0.048, 0.033, { rx: -0.29, b: 0.0008 });
  for (let i = 0; i < 3; i++) B.box(0.024, 0.006, 0.006, M.grip, 0, -0.03 - i * 0.024, 0.004 + i * 0.007, { b: 0.002 }); // 指槽凸棱

  // 弹匣（握把内，露出加厚防滑底板）
  const mag = new THREE.Group();
  B.box(0.022, 0.098, 0.031, M.gunmetal, 0, -0.049, 0, { b: 0.002, p: mag });
  B.box(0.03, 0.01, 0.044, M.rubber, 0, -0.104, 0.002, { b: 0.0025, p: mag });
  g.add(mag);

  Object.assign(r, {
    mag, magPos: [0, 0.0, 0.021], magRot: -0.29, magLen: 0.105, magHand: [-0.03, -0.09, 0.02], magTravel: 0.7,
    magDebris: { size: [0.022, 0.11, 0.032], color: 0x1a1b1d },
    bolt: slide, boltFire: 0.028, chargeTravel: 0.042, slideLock: true, handle: null,
    muzzle: new THREE.Object3D(), flashScale: 0.32,
    sight: { y: 0.059, z: 0.068, eye: 0.34 },
    rail: { y: 0.052, z: 0.02, mount: 'slide' }, optParent: slide,
    base: [0.11, -0.15, -0.33],
    H0: [-0.03, -0.05, 0.03], CH: [0.0, 0.06, 0.06], CHB: [0.0, 0.06, 0.1],
    reloadPose: { R: [0.22, 0.22, -0.38], P: [-0.05, 0.095, -0.02] },
    chargePose: { R: [0.16, -0.24, -0.28], P: [-0.01, 0.06, -0.05] },
    grip: { pos: [0.004, -0.045, 0.045], rx: -0.3 },
    casing: { r: 0.0045, l: 0.019, pos: [0.015, 0.05, -0.02], speed: 0.8 },
  });
  r.muzzle.position.set(0, 0.037, -0.112);
  slide.add(r.muzzle);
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
