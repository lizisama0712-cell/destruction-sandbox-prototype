// 配件：数值修正 + 简单模型。数值整体偏保守；后坐力与消音给得多一些。
// mods 为比例修正（-0.18 = 减少 18%），按顺序相乘；add 为直接加减。
import * as THREE from 'three';
import { CFG } from './config.js';
import { GUNS, gunMats, bevelBox, profileGeo, holoReticle } from './guns.js';

export const SLOT_NAMES = { muzzle: '枪口', optic: '瞄具', underbarrel: '下挂', mag: '弹匣', stock: '枪托' };

export const ATTACHMENTS = {
  suppressor: {
    slot: 'muzzle', name: '消音器', desc: '大幅降低枪声、几乎没有枪口焰，后坐力明显降低；开镜略慢',
    mods: { recoilPitch: -0.16, recoilYaw: -0.12, adsTime: 0.06, projectileSpeed: 0.04, loudness: -0.75 }, suppressed: true, flashMul: 0.08,
  },
  compensator: {
    slot: 'muzzle', name: '补偿器', desc: '强力压制枪口上跳，水平晃动略增，枪声更大',
    mods: { recoilPitch: -0.24, recoilYaw: 0.05, loudness: 0.1 }, flashMul: 1.15,
  },
  brake: {
    slot: 'muzzle', name: '制退器', desc: '强力压制水平晃动、略降上跳，枪声和枪口焰更大',
    mods: { recoilYaw: -0.3, recoilPitch: -0.08, loudness: 0.25, fireShake: 0.1 }, flashMul: 1.45,
  },
  reddot: { slot: 'optic', name: '红点瞄具', desc: '视野开阔，开镜几乎不变慢', mods: { adsTime: 0.02 }, adsFov: 60, height: 0.031, eye: 0.19, len: 0.048, pistolHeight: 0.023, pistolEye: 0.27 },
  holo: { slot: 'optic', name: '全息瞄具', desc: '大视窗、略有放大', mods: { adsTime: 0.04 }, adsFov: 57, height: 0.038, eye: 0.2, len: 0.082 },
  scope: {
    slot: 'optic', name: '2.5 倍镜', desc: '中距离放大，开镜明显变慢、移动略慢',
    mods: { adsTime: 0.16, moveMul: -0.03, adsSpreadMul: -0.15 }, adsFov: 34, height: 0.04, eye: 0.15, len: 0.2,
  },
  vgrip: { slot: 'underbarrel', name: '垂直握把', desc: '明显降低上跳，开镜稍慢', mods: { recoilPitch: -0.18, adsTime: 0.04 } },
  agrip: { slot: 'underbarrel', name: '斜握把', desc: '开镜更快，略降后坐', mods: { adsTime: -0.08, recoilPitch: -0.06, recoilYaw: -0.06 } },
  extmag: {
    slot: 'mag', name: '扩容弹匣', desc: '弹匣容量增加，换弹和开镜变慢',
    mods: { reloadTime: 0.12, tacticalReloadTime: 0.12, adsTime: 0.05, moveMul: -0.02 }, magAdd: { default: 10, pistol: 7 },
  },
  fastmag: { slot: 'mag', name: '快拔弹匣', desc: '换弹稍快（带拉环）', mods: { reloadTime: -0.12, tacticalReloadTime: -0.12 } },
  heavystock: {
    slot: 'stock', name: '重型枪托', desc: '更稳：后坐降低，开镜与移动稍慢',
    mods: { recoilPitch: -0.12, recoilYaw: -0.12, adsTime: 0.06, moveMul: -0.02 },
  },
  lightstock: { slot: 'stock', name: '轻量枪托', desc: '更灵活：开镜和移动更快，后坐略增', mods: { adsTime: -0.1, moveMul: 0.03, recoilPitch: 0.06 } },
};

// —— 配装保存 ——
const LOADOUT_KEY = 'destruction-proto-loadout-v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(LOADOUT_KEY) || '{}'); } catch { saved = {}; }

export function loadLoadout(id) {
  const def = GUNS[id];
  const src = saved[id] || def.defaults || {};
  const out = {};
  for (const [slot, list] of Object.entries(def.slots)) if (src[slot] && list.includes(src[slot])) out[slot] = src[slot];
  return out;
}
export function saveLoadout(id, att) {
  saved[id] = { ...att };
  try { localStorage.setItem(LOADOUT_KEY, JSON.stringify(saved)); } catch { /* 忽略 */ }
}

// —— 有效数值 = 基础数值 × 配件修正 ——
export function computeStats(id, att) {
  const def = GUNS[id];
  const st = { ...def.cfg() };
  if (id === 'hc30') {
    Object.assign(st, { adsFov: CFG.camera.adsFov, headMul: 1.6, limbMul: 0.8, loudness: 1, brickDamage: 0, craterRadius: CFG.terrain.craterRadius });
  }
  st.id = id;
  st.explosive = !!def.explosive;
  st.suppressed = false;
  st.flashMul = 1;
  for (const aid of Object.values(att || {})) {
    const a = ATTACHMENTS[aid];
    if (!a) continue;
    for (const [k, v] of Object.entries(a.mods || {})) if (typeof st[k] === 'number') st[k] *= 1 + v;
    if (a.magAdd) st.magazineSize += a.magAdd[id] ?? a.magAdd.default;
    if (a.adsFov) st.adsFov = a.adsFov;
    if (a.suppressed) st.suppressed = true;
    if (a.flashMul) st.flashMul *= a.flashMul;
  }
  st.magazineSize = Math.round(st.magazineSize);
  return st;
}

// —— 模型 ——
const reticleCache = {};
function reticleTex(kind) {
  if (reticleCache[kind]) return reticleCache[kind];
  if (kind === 'holo') return (reticleCache.holo = holoReticle());
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = g.strokeStyle = 'rgba(255,50,35,1)';
  if (kind === 'dot') {
    g.beginPath(); g.arc(64, 64, 9, 0, Math.PI * 2); g.fill();
  } else { // scope：细十字 + 中心点 + 粗外段
    g.fillStyle = 'rgba(20,20,20,1)';
    g.fillRect(63, 0, 2, 128); g.fillRect(0, 63, 128, 2);
    g.fillRect(61, 0, 6, 34); g.fillRect(61, 94, 6, 34); g.fillRect(0, 61, 34, 6); g.fillRect(94, 61, 34, 6);
    g.fillStyle = 'rgba(255,50,35,1)';
    g.beginPath(); g.arc(64, 64, 4, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (reticleCache[kind] = t);
}

function mesh(geo, mat, x, y, z, parent, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}
const cylZ = (r, l, seg = 12, r1 = r) => new THREE.CylinderGeometry(r1, r, l, seg).rotateX(Math.PI / 2);

function buildMuzzle(aid, rig) {
  const M = gunMats();
  const grp = new THREE.Group();
  const small = rig.id === 'pistol' || rig.id === 'smg';
  let len;
  if (aid === 'suppressor') {
    const R = small ? 0.0165 : 0.0205;
    len = small ? 0.135 : 0.178;
    // 主消音筒（金属烤漆）+ 中段菱形滚花防滑套 + 快拆锁环 + 端面导流腔
    mesh(cylZ(R, len, 18), M.gunmetal, 0, 0, -len / 2, grp);
    mesh(cylZ(R + 0.0008, len * 0.42, 18), M.grip, 0, 0, -len * 0.52, grp);
    mesh(cylZ(R + 0.0024, 0.016, 16), M.steel, 0, 0, -0.008, grp);
    mesh(cylZ(R + 0.0018, 0.012, 16), M.black, 0, 0, -len + 0.006, grp);
    mesh(cylZ(R * 0.42, 0.004, 12), M.dark, 0, 0, -len - 0.001, grp);
  } else if (aid === 'compensator') {
    len = 0.058;
    mesh(cylZ(0.0138, len, 14), M.gunmetal, 0, 0, -len / 2, grp);
    mesh(cylZ(0.0155, 0.008, 12), M.steel, 0, 0, -0.004, grp); // 锁紧垫环
    for (let i = 0; i < 3; i++) {
      mesh(bevelBox(0.013, 0.0045, 0.009, 0.001), M.dark, 0, 0.0128, -0.013 - i * 0.014, grp);
      for (const sx of [-1, 1]) mesh(bevelBox(0.003, 0.008, 0.008, 0.0006), M.dark, sx * 0.0132, 0.002, -0.013 - i * 0.014, grp);
    }
    mesh(cylZ(0.008, 0.004, 10), M.dark, 0, 0, -len - 0.001, grp);
  } else {
    len = 0.064;
    mesh(cylZ(0.015, 0.012, 12), M.steel, 0, 0, -0.006, grp);
    mesh(bevelBox(0.036, 0.025, len - 0.006, 0.004), M.gunmetal, 0, 0, -len / 2 - 0.003, grp);
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) mesh(bevelBox(0.004, 0.017, 0.01, 0.0006), M.dark, sx * 0.0178, 0, -0.016 - i * 0.016, grp);
    mesh(cylZ(0.0085, 0.004, 10), M.dark, 0, 0, -len - 0.001, grp);
  }
  return { grp, len };
}

function buildOptic(aid, M, rig) {
  const grp = new THREE.Group();
  const a = ATTACHMENTS[aid];
  const isPistol = rig && rig.id === 'pistol';
  const h = isPistol && a.pistolHeight ? a.pistolHeight : a.height;
  const retMat = (kind, size) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({
      map: reticleTex(kind), transparent: true, depthWrite: false, toneMapped: false,
      blending: kind === 'scope' ? THREE.NormalBlending : THREE.AdditiveBlending,
    }));
    m.renderOrder = 5;
    return m;
  };
  if (aid === 'reddot') {
    const s = isPistol ? 0.72 : 1.0;
    // Aimpoint / RMR 风格：快拆底座 + 锁扣螺丝 + 圆形镜筒 + 侧边电池亮度旋钮 + 顶部调校帽
    mesh(bevelBox(0.029 * s, 0.01 * s, 0.044 * s, 0.002), M.gunmetal, 0, 0.005 * s, 0, grp);
    if (!isPistol) mesh(bevelBox(0.006, 0.008, 0.018, 0.001), M.steel, -0.016, 0.005, 0, grp); // 导轨快拆杆
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0195 * s, 0.0034 * s, 8, 24), M.black);
    ring.position.set(0, h, -0.008 * s); grp.add(ring);
    mesh(bevelBox(0.011 * s, Math.max(0.004, h - 0.01 * s), 0.02 * s, 0.002), M.black, 0, 0.01 * s + Math.max(0.004, h - 0.01 * s) / 2, 0.002, grp);
    // 右侧亮度电池旋钮 + 顶部风偏盖
    mesh(new THREE.CylinderGeometry(0.0055 * s, 0.0055 * s, 0.009 * s, 10), M.steel, 0.021 * s, h - 0.004 * s, -0.004 * s, grp, 0, 0, Math.PI / 2);
    mesh(new THREE.CylinderGeometry(0.0042 * s, 0.0042 * s, 0.006 * s, 10), M.steel, 0, h + 0.022 * s, -0.008 * s, grp);
    mesh(new THREE.CircleGeometry(0.0182 * s, 24), M.lens, 0, h, -0.007 * s, grp);
    const r = retMat('dot', 0.0085 * s); r.position.set(0, h, -0.006 * s); grp.add(r);
  } else if (aid === 'holo') {
    // EOTech EXPS3 风格：双层防滚外罩 + 内框 + 电池仓前鼓 + 侧按钮 + 导轨快拆扣
    mesh(bevelBox(0.042, 0.016, 0.086, 0.003), M.gunmetal, 0, 0.008, 0, grp);
    mesh(bevelBox(0.036, 0.018, 0.034, 0.003), M.black, 0, 0.016, -0.036, grp); // 前置电池仓鼓包
    mesh(bevelBox(0.006, 0.01, 0.024, 0.0015), M.steel, -0.022, 0.008, 0.008, grp); // 左侧快拆杆
    for (const sx of [-1, 1]) {
      mesh(bevelBox(0.0065, 0.044, 0.058, 0.002), M.gunmetal, sx * 0.023, h, -0.006, grp); // 外层金属防滚罩
      mesh(bevelBox(0.003, 0.038, 0.05, 0.001), M.black, sx * 0.0195, h, -0.006, grp); // 内层黑框
    }
    mesh(bevelBox(0.052, 0.0065, 0.062, 0.002), M.gunmetal, 0, h + 0.023, -0.006, grp);
    mesh(bevelBox(0.018, 0.013, 0.02, 0.002), M.grip, 0.024, 0.012, 0.022, grp); // 侧边按键模块
    mesh(new THREE.PlaneGeometry(0.038, 0.038), M.lens, 0, h, -0.032, grp);
    const r = retMat('holo', 0.018); r.position.set(0, h, -0.031); grp.add(r);
  } else {
    // 2.5 倍镜（LPVO/ACOG 风格）：主镜管 + 防滑变倍环 + 高低/风偏刻度塔轮 + 双螺丝镜环 + 目镜护圈 + 镀膜镜片
    mesh(cylZ(0.013, 0.125, 16), M.gunmetal, 0, h, -0.005, grp);
    mesh(cylZ(0.0152, 0.018, 16), M.grip, 0, h, 0.036, grp); // 防滑变倍环
    mesh(cylZ(0.02, 0.048, 18, 0.013), M.gunmetal, 0, h, -0.088, grp);
    mesh(cylZ(0.018, 0.044, 18), M.gunmetal, 0, h, 0.072, grp);
    mesh(cylZ(0.0192, 0.01, 18), M.rubber, 0, h, 0.094, grp); // 目镜防撞橡胶环
    for (const zz of [-0.042, 0.03]) {
      mesh(bevelBox(0.022, h - 0.004, 0.014, 0.002), M.black, 0, (h - 0.004) / 2 + 0.002, zz, grp);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0142, 0.0028, 8, 18), M.black);
      ring.position.set(0, h, zz); grp.add(ring);
      for (const sx of [-1, 1]) mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.008, 6), M.steel, sx * 0.014, h - 0.012, zz, grp, 0, 0, Math.PI / 2);
    }
    mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.014, 12), M.grip, 0, h + 0.018, -0.005, grp); // 顶部高程塔轮
    mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.014, 12), M.grip, 0.018, h, -0.005, grp, 0, 0, Math.PI / 2); // 右侧风偏塔轮
    mesh(new THREE.CircleGeometry(0.0168, 22), M.lens, 0, h, 0.098, grp);
    mesh(new THREE.CircleGeometry(0.0185, 22), M.lens, 0, h, -0.112, grp, 0, Math.PI, 0);
    const r = retMat('scope', 0.03); r.position.set(0, h, 0.0); grp.add(r);
  }
  return grp;
}

function buildUnder(aid, M) {
  const grp = new THREE.Group();
  mesh(bevelBox(0.026, 0.011, 0.044, 0.002), M.gunmetal, 0, -0.005, 0, grp);
  mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.03, 8), M.steel, 0, -0.005, 0, grp, 0, 0, Math.PI / 2); // 导轨锁紧螺杆
  if (aid === 'vgrip') {
    mesh(new THREE.CylinderGeometry(0.0168, 0.0155, 0.092, 14), M.grip, 0, -0.056, 0, grp);
    mesh(new THREE.CylinderGeometry(0.0175, 0.0175, 0.012, 14), M.black, 0, -0.098, 0, grp); // 底部防水盖
    for (let i = 0; i < 3; i++) mesh(new THREE.TorusGeometry(0.0168, 0.0016, 5, 16), M.dark, 0, -0.03 - i * 0.022, 0, grp, Math.PI / 2);
  } else {
    mesh(profileGeo([[-0.048, 0], [0.032, 0], [0.042, -0.013], [-0.032, -0.038]], 0.026, 0.0035), M.grip, 0, -0.008, 0, grp);
    mesh(bevelBox(0.022, 0.014, 0.01, 0.002), M.black, 0, -0.028, -0.036, grp); // 前端挡指块
  }
  return grp;
}

function buildStock(aid, rig, M) {
  const grp = new THREE.Group();
  const z0 = rig.id === 'smg' ? 0.135 : rig.id === 'ak' ? 0.12 : 0.22;
  const y0 = rig.id === 'ak' ? 0.0 : 0.02;
  if (aid === 'heavystock') {
    grp.add(new THREE.Mesh(profileGeo([[z0, y0 + 0.03], [z0 + 0.2, y0 + 0.035], [z0 + 0.215, y0 + 0.02], [z0 + 0.215, y0 - 0.11], [z0 + 0.19, y0 - 0.115], [z0 + 0.08, y0 - 0.06], [z0, y0 - 0.035]], 0.05, 0.005), M.poly));
    mesh(bevelBox(0.052, 0.15, 0.014, 0.004), M.rubber, 0, y0 - 0.04, z0 + 0.222, grp);
    mesh(bevelBox(0.04, 0.02, 0.1, 0.005), M.poly, 0, y0 + 0.045, z0 + 0.12, grp); // 托腮
  } else {
    // 轻量骨架枪托：几根细杆 + 托板
    const pts = [[z0, y0 + 0.02], [z0 + 0.2, y0 + 0.02], [z0 + 0.2, y0 - 0.09], [z0 + 0.06, y0 - 0.03]];
    for (let i = 0; i < pts.length; i++) {
      const [za, ya] = pts[i], [zb, yb] = pts[(i + 1) % pts.length];
      const len = Math.hypot(zb - za, yb - ya);
      const m = mesh(bevelBox(0.012, 0.01, len, 0.002), M.gunmetal, 0, (ya + yb) / 2, (za + zb) / 2, grp);
      m.rotation.x = Math.atan2(-(yb - ya), zb - za);
    }
    mesh(bevelBox(0.04, 0.12, 0.012, 0.003), M.rubber, 0, y0 - 0.035, z0 + 0.205, grp);
  }
  return grp;
}

// 把配件装到 rig 上；会修改瞄准线、枪口位置、左手位置等
export function applyAttachments(rig, att) {
  const M = gunMats();
  rig.att = { ...att };
  // 枪口
  if (att.muzzle) {
    const { grp, len } = buildMuzzle(att.muzzle, rig);
    grp.position.copy(rig.muzzle.position);
    rig.muzzle.parent.add(grp);
    rig.muzzle.position.z -= len;
    if (rig.flashHider) rig.flashHider.visible = false;
  }
  // 瞄具
  if (att.optic && rig.rail) {
    const a = ATTACHMENTS[att.optic];
    const isPistol = rig.id === 'pistol';
    const optH = isPistol && a.pistolHeight ? a.pistolHeight : a.height;
    const optEye = isPistol && a.pistolEye ? a.pistolEye : a.eye;
    const parent = rig.optParent || rig.group;
    const R = rig.rail;
    const grp = buildOptic(att.optic, M, rig);
    let lift = 0;
    if (R.mount === 'side' || R.mount === 'claw') {
      // AK 左侧燕尾槽挂座 / MP5 爪式座：额外一个底座把瞄具抬高
      lift = 0.018;
      const mt = new THREE.Mesh(bevelBox(0.028, lift, 0.07, 0.003), M.black);
      mt.position.set(0, R.y + lift / 2, R.z);
      parent.add(mt);
      if (R.mount === 'side') {
        const arm = new THREE.Mesh(bevelBox(0.006, 0.042, 0.05, 0.002), M.black);
        arm.position.set(-0.027, R.y - 0.005, R.z);
        parent.add(arm);
      }
    }
    grp.position.set(0, R.y + lift, R.z);
    parent.add(grp);
    rig.sight = { y: R.y + lift + optH, z: R.z + (att.optic === 'scope' ? 0.06 : 0.0), eye: optEye };
    if (rig.buis) for (const b of rig.buis) b.scale.y = 0.25; // 折倒机械瞄具
  }
  // 下挂握把：左手改握在握把上
  if (att.underbarrel && rig.under) {
    const grp = buildUnder(att.underbarrel, M);
    grp.position.set(0, rig.under.y, rig.under.z);
    rig.group.add(grp);
    rig.H0 = att.underbarrel === 'vgrip'
      ? [-0.012, rig.under.y - 0.055, rig.under.z]
      : [-0.02, rig.under.y - 0.02, rig.under.z + 0.01];
  }
  // 弹匣
  if (att.mag === 'extmag') {
    const k = rig.id === 'pistol' ? 1.35 : 1.3;
    rig.mag.scale.y = k;
    rig.magLen *= k;
    rig.magDebris = { ...rig.magDebris, size: [rig.magDebris.size[0], rig.magDebris.size[1] * k, rig.magDebris.size[2]] };
  } else if (att.mag === 'fastmag') {
    const tab = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.003, 5, 12, Math.PI), gunMats().accent);
    const ez = rig.magEnd ? rig.magEnd[0] : 0;
    const ey = rig.magEnd ? rig.magEnd[1] : -rig.magLen;
    tab.position.set(0, ey - 0.01, ez);
    tab.rotation.set(0, Math.PI / 2, Math.PI);
    rig.mag.add(tab);
  }
  // 枪托
  if (att.stock && rig.stock) {
    rig.stock.visible = false;
    rig.group.add(buildStock(att.stock, rig, M));
  }
  return rig;
}

export function buildRig(id, att) {
  const rig = GUNS[id].build();
  rig.id = id;
  return applyAttachments(rig, att || {});
}
