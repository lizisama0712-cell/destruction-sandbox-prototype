// 第一人称枪模：任意一把枪（rig 由 guns.js / attachments.js 生成）+ 双手 + 关键帧换弹 + 切枪 + 改装展示姿势。
// 独立场景渲染，不会穿进墙里。
import * as THREE from 'three';
import { gunMats, bevelBox } from './guns.js';
import { buildRig } from './attachments.js';

const rand = (a, b) => a + Math.random() * (b - a);

// —— 关键帧轨道（smoothstep 插值）——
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

// 换弹时间线（0..1）：卸匣 → 旧匣掉落 → 取新匣插入 → 拍底 →（空仓）拉机柄/拉套筒
function reloadDef(r) {
  const H0 = r.H0, CH = r.CH, CHB = r.CHB;
  const R = r.reloadPose.R, P = r.reloadPose.P, CR = r.chargePose.R, CP = r.chargePose.P;
  const t = r.magTravel, M0 = r.magPos, L = r.magLen;
  const slapA = [M0[0], M0[1] - L - 0.06, M0[2]], slapB = [M0[0], M0[1] - L, M0[2]];
  return {
    gunRot: [[0, [0, 0, 0]], [0.12, R], [0.64, R], [0.7, [R[0] + 0.07, R[1], R[2] + 0.03]], [0.74, [R[0] - 0.02, R[1], R[2]]], [0.8, CR], [0.92, CR], [1, [0, 0, 0]]],
    gunPos: [[0, [0, 0, 0]], [0.12, P], [0.7, P], [0.72, [P[0], P[1] + 0.025, P[2]]], [0.75, P], [0.8, CP], [0.92, CP], [1, [0, 0, 0]]],
    magOff: [[0, [0, 0, 0, 0]], [0.2, [0, 0, 0, 0]], [0.24, [0, -0.03 * t, 0, 0]], [0.32, [-0.02 * t, -0.3 * t, 0.03 * t, 0.2]],
      [0.45, [-0.2 * t, -0.42 * t, 0.12 * t, 0.4]], [0.56, [-0.05 * t, -0.15 * t, 0.02 * t, -0.25]], [0.645, [0, 0, 0, 0]], [1, [0, 0, 0, 0]]],
    handW: [[0, [0]], [0.08, [0]], [0.18, [1]], [0.69, [1]], [0.72, [0]], [1, [0]]],
    hand: [[0, H0], [0.08, H0], [0.69, slapA], [0.72, slapA], [0.745, slapB], [0.8, CH], [0.84, CHB], [0.88, CHB], [0.96, H0], [1, H0]],
    handRot: [[0, [0, 0, 0]], [0.18, [0.3, 0, 0.4]], [0.69, [0.3, 0, 0.4]], [0.74, [-0.4, 0, 0]], [0.8, [0, 0.3, -0.6]],
      [0.88, [0, 0.3, -0.6]], [0.96, [0, 0, 0]], [1, [0, 0, 0]]],
    bolt: [[0, [0]], [0.8, [0]], [0.84, [1]], [0.875, [1]], [0.89, [0]], [1, [0]]],
    hidden: [0.325, 0.45],
    events: [[0.22, 'magOut'], [0.325, 'magDrop'], [0.64, 'magIn'], [0.725, 'slap'], [0.84, 'boltBack'], [0.885, 'boltFwd']],
  };
}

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

export class ViewModel {
  constructor(renderer) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
    // 战地 3/4 风格三点布光（冷天光 + 暖主光 + 边缘金属轮廓高光）
    this.scene.add(new THREE.HemisphereLight(0xdceaff, 0x453b31, 0.85));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.35);
    key.position.set(1.2, 2.2, 1.6);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fc4ff, 1.55);
    rim.position.set(-1.6, 0.7, -1.1);
    this.scene.add(rim);
    const fill = new THREE.DirectionalLight(0xffdfc0, 0.45);
    fill.position.set(0.3, -1.2, 1.2);
    this.scene.add(fill);
    if (renderer) this._envMap(renderer);
    this.flashLight = new THREE.PointLight(0xffb060, 0, 3, 2);
    this.scene.add(this.flashLight);

    this.root = new THREE.Group();
    this.scene.add(this.root);
    this._buildArms();
    this.flashMat = new THREE.MeshBasicMaterial({ map: starTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.casingMat = gunMats().brass;

    this.base = new THREE.Vector3();
    this.adsPos = new THREE.Vector3();
    this.kick = 0; this.kickV = 0;
    this.kickRot = 0; this.kickRotV = 0;
    this.boltFire = 0;
    this.sway = new THREE.Vector2();
    this.sprintW = 0; this.adsW = 0; this.dashW = 0;
    this.flashT = 0;
    this.heat = 0;
    this.casings = [];
    this.prevF = -1;
    this.onEvent = null;
    this.shownAmmo = -1;
    this.inspectT = 0;
    this._muzzleWorld = new THREE.Vector3();
    this.rig = null;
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

  _buildArms() {
    const M = gunMats();
    const add = (geo, mat, x, y, z, parent, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
      parent.add(m);
      return m;
    };
    const bb = (w, h, d, mat, x, y, z, parent, rx, ry, rz, b) => add(bevelBox(w, h, d, b), mat, x, y, z, parent, rx, ry, rz);
    // 右手（战术手套 + 碳纤维护指壳 + 腕部魔术贴束带 + 迷彩作战服长袖）
    const rh = this.rh = new THREE.Group();
    bb(0.062, 0.095, 0.082, M.glove, 0.012, 0, 0.01, rh, 0, 0, 0, 0.012);
    bb(0.05, 0.028, 0.022, M.knuckle, 0.028, 0.028, 0.008, rh, 0, 0, 0, 0.006); // 手背碳纤维硬护壳
    for (let i = 0; i < 3; i++) {
      bb(0.072, 0.023, 0.032, M.glove, 0.0, 0.03 - i * 0.027, -0.04, rh, 0, 0, 0, 0.008);
      bb(0.014, 0.016, 0.014, M.knuckle, 0.034, 0.03 - i * 0.027, -0.032, rh, 0, 0, 0, 0.004); // 指节护块
    }
    bb(0.022, 0.05, 0.022, M.glove, -0.03, 0.05, 0.0, rh, 0, 0, -0.4, 0.008);
    const ra = new THREE.Group();
    ra.position.set(0.02, -0.03, 0.05);
    rh.add(ra);
    ra.lookAt(0.25, -0.45, 0.55);
    bb(0.086, 0.086, 0.42, M.sleeve, 0, 0, 0.24, ra, 0, 0, 0, 0.022);
    bb(0.092, 0.092, 0.052, M.cuff, 0, 0, 0.042, ra, 0, 0, 0, 0.012); // 袖口折边
    bb(0.076, 0.076, 0.024, M.knuckle, 0, 0, 0.004, ra, 0, 0, 0, 0.006); // 腕部魔术贴束带
    // 左手（可动画：分指战术手套 + 硬壳护指 + 迷彩长袖）
    const lh = this.lh = new THREE.Group();
    bb(0.05, 0.086, 0.086, M.glove, -0.012, 0, 0.0, lh, 0, 0, 0, 0.012);
    bb(0.022, 0.032, 0.056, M.knuckle, -0.032, 0.012, -0.005, lh, 0, 0, 0, 0.006); // 左手背碳纤维护壳
    for (let i = 0; i < 3; i++) {
      bb(0.026, 0.023, 0.072, M.glove, 0.022, 0.03 - i * 0.027, -0.005, lh, 0, 0, 0, 0.008);
      bb(0.014, 0.016, 0.018, M.knuckle, 0.018, 0.03 - i * 0.027, 0.026, lh, 0, 0, 0, 0.004);
    }
    bb(0.02, 0.046, 0.022, M.glove, 0.01, 0.046, 0.03, lh, 0.4, 0, 0, 0.007);
    const la = new THREE.Group();
    la.position.set(-0.02, -0.03, 0.04);
    lh.add(la);
    la.lookAt(-0.2, -0.32, 0.4);
    bb(0.082, 0.082, 0.46, M.sleeve, 0, 0, 0.255, la, 0, 0, 0, 0.022);
    bb(0.088, 0.088, 0.052, M.cuff, 0, 0, 0.042, la, 0, 0, 0, 0.012);
    bb(0.072, 0.072, 0.024, M.knuckle, 0, 0, 0.004, la, 0, 0, 0, 0.006);
  }

  // 换上一把枪（或同一把枪换了配件）
  setRig(id, att) {
    if (this.rig) {
      const old = this.rig.group;
      const sharedMats = new Set(Object.values(gunMats()));
      sharedMats.add(this.flashMat);
      sharedMats.add(this.casingMat);
      old.remove(this.rh, this.lh);
      this.root.remove(old);
      old.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) {
          if (!sharedMats.has(m)) m.dispose();
        }
      });
      if (this.rig.ammoScreen?.tex) this.rig.ammoScreen.tex.dispose();
      if (this.casingGeo) this.casingGeo.dispose();
    }
    const r = this.rig = buildRig(id, att);
    this.gun = r.group;
    // 展示用包围盒（不含手臂）
    r.bounds = new THREE.Box3().setFromObject(r.group);
    this.root.add(r.group);
    r.group.add(this.rh, this.lh);
    this.rh.position.fromArray(r.grip.pos);
    this.rh.rotation.set(r.grip.rx, 0, 0);
    this.lh.position.fromArray(r.H0);
    this.base.fromArray(r.base);
    this.adsPos.set(0, -r.sight.y, -r.sight.eye - r.sight.z);
    this.mag = r.mag;
    this.bolt = r.bolt;
    this.boltZ0 = r.bolt ? r.bolt.position.z : 0;
    this.handle = r.handle;
    this.handleZ0 = r.handle ? r.handle.position.z : 0;
    this.muzzle = r.muzzle;
    // 枪口焰
    const fs = r.flashScale;
    this.flash = new THREE.Group();
    this.flash.add(new THREE.Mesh(new THREE.PlaneGeometry(0.42 * fs, 0.42 * fs), this.flashMat));
    for (let i = 0; i < 2; i++) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(0.22 * fs, 0.6 * fs), this.flashMat);
      side.rotation.x = Math.PI / 2; side.rotation.y = i * Math.PI / 2; side.position.z = -0.22 * fs;
      this.flash.add(side);
    }
    if (r.flashSide || r.att.muzzle === 'brake') {
      for (const sx of [-1, 1]) {
        const s = new THREE.Mesh(new THREE.PlaneGeometry(0.22 * fs, 0.1 * fs), this.flashMat);
        s.position.set(sx * 0.12 * fs, 0, 0.08 * fs); s.rotation.x = Math.PI / 2;
        this.flash.add(s);
      }
    }
    this.flash.visible = false;
    this.muzzle.add(this.flash);
    this.casingGeo = new THREE.CylinderGeometry(r.casing.r, r.casing.r, r.casing.l, 8);
    for (const c of this.casings) c.mesh.geometry = this.casingGeo;
    this.clipFull = makeClip(reloadDef(r));
    this.clipTac = makeClip(tactical(reloadDef(r)));
    this.prevF = -1;
    this.shownAmmo = -1;
    this.heat = 0;
    return r;
  }

  _drawAmmo(n, reloading) {
    const s = this.rig.ammoScreen;
    const g = s.canvas.getContext('2d');
    g.fillStyle = '#070d0a'; g.fillRect(0, 0, 128, 64);
    g.strokeStyle = '#1f3a2e'; g.lineWidth = 3; g.strokeRect(2, 2, 124, 60);
    const col = reloading ? '#ffb347' : n <= 6 ? '#ff5a3a' : '#7dffb0';
    g.fillStyle = col;
    g.font = 'bold 40px Consolas, monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(reloading ? 'RLD' : String(n).padStart(2, '0'), 64, 27);
    // 底部余弹条
    g.fillStyle = '#162820'; g.fillRect(10, 50, 108, 7);
    const frac = reloading ? 0.5 : Math.max(0, Math.min(1, n / 30));
    g.fillStyle = col; g.fillRect(10, 50, Math.round(108 * frac), 7);
    s.tex.needsUpdate = true;
  }

  onFire(st) {
    const ads = this.adsW;
    this.kickV += st.kickBack * 45 * (1 - ads * 0.4);
    this.kickRotV += st.kickRot * 45 * (1 - ads * 0.5);
    this.boltFire = 1;
    this.flashT = 0.045;
    this.flashK = Math.min(1.6, st.flashMul);
    this.flash.visible = true;
    this.flash.rotation.z = Math.random() * Math.PI;
    this.flash.scale.setScalar(rand(0.8, 1.25) * this.flashK);
    if (this.rig.heatMat) this.heat = Math.min(1, this.heat + 0.035);
    let c = this.casings.find((k) => !k.mesh.visible);
    if (!c && this.casings.length < 16) {
      c = { mesh: new THREE.Mesh(this.casingGeo, this.casingMat), v: new THREE.Vector3(), w: 0, t: 0 };
      this.scene.add(c.mesh);
      this.casings.push(c);
    }
    if (c) {
      const cs = this.rig.casing;
      this.gun.updateWorldMatrix(true, false);
      c.mesh.position.fromArray(cs.pos).applyMatrix4(this.gun.matrixWorld);
      c.v.set(rand(1.2, 1.8), rand(0.9, 1.4), rand(0.1, 0.4)).multiplyScalar(cs.speed);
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

  // 改装界面：把枪摆成侧面展示，返回各配件位置在屏幕上的坐标
  // o: { fov, frac（枪长占屏幕宽度的比例）, fracH（枪高占屏幕高度的比例）, cx（屏幕水平中心 NDC）, cy（屏幕垂直中心 NDC） }
  updateInspect(dt, aspect, o = {}) {
    const r = this.rig;
    const fov = o.fov ?? 40, frac = Math.max(0.18, o.frac ?? 0.6), fracH = Math.max(0.18, o.fracH ?? 0.55);
    const cx = o.cx ?? 0, cy = o.cy ?? 0.06;
    this.camera.fov = fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.inspectT += dt;
    this.rh.visible = this.lh.visible = false;
    this.flash.visible = false;
    this.flashLight.intensity = 0;
    this.gun.position.set(0, 0, 0);
    this.gun.rotation.set(0, 0, 0);
    this.mag.position.fromArray(r.magPos);
    this.mag.rotation.x = r.magRot;
    this.mag.visible = true;
    if (this.bolt) this.bolt.position.z = this.boltZ0;
    if (this.handle) this.handle.position.z = this.handleZ0;
    const size = r.bounds.getSize(new THREE.Vector3());
    const center = r.bounds.getCenter(new THREE.Vector3());
    const L = Math.max(size.z, 0.42);
    const H = Math.max(size.y, 0.24);
    const tanH = Math.tan(fov / 2 * Math.PI / 180);
    // 同时受可用宽、高约束，避免小窗口或窄屏下枪模溢出重叠
    const dW = L / (2 * tanH * aspect * frac);
    const dH = H / (2 * tanH * fracH);
    const d = Math.max(dW, dH);
    const yaw = -Math.PI / 2 + Math.sin(this.inspectT * 0.5) * 0.18;
    this.root.rotation.set(0.08, yaw, 0);
    this.root.updateMatrix();
    const c = center.clone().applyEuler(this.root.rotation);
    const visH = 2 * d * tanH;
    const visW = visH * aspect;
    this.root.position.set(cx * visW / 2 - c.x, cy * visH / 2 - c.y, -d - c.z);
    this.root.updateMatrixWorld(true);
  }

  // 各配件槽位的锚点（枪体坐标）
  slotAnchors() {
    const r = this.rig;
    const a = {};
    a.muzzle = r.muzzle.getWorldPosition(new THREE.Vector3());
    if (r.rail) { const p = new THREE.Vector3(0, r.rail.y + 0.02, r.rail.z); (r.optParent || r.group).localToWorld(p); a.optic = p; }
    if (r.under) a.underbarrel = r.group.localToWorld(new THREE.Vector3(0, r.under.y - 0.03, r.under.z));
    a.mag = r.group.localToWorld(new THREE.Vector3(r.magPos[0], r.magPos[1] - r.magLen * 0.6, r.magPos[2]));
    if (r.stock) a.stock = r.group.localToWorld(new THREE.Vector3(0, -0.02, r.id === 'smg' ? 0.26 : r.id === 'ak' ? 0.35 : 0.33));
    return a;
  }

  update(dt, s) {
    // s: { speed, grounded, sprint, ads, adsTime, reloadF (0..1|-1), reloadEmpty, dash, mouseDX, mouseDY, bobPhase, firing, landDip, ammo, lower, hide }
    const r = this.rig;
    this.rh.visible = this.lh.visible = true;
    const reloading = s.reloadF >= 0;
    const k = (w, target, rate) => w + (target - w) * Math.min(1, rate * dt);
    this.sprintW = k(this.sprintW, s.sprint && !s.firing && !reloading ? 1 : 0, 9);
    this.adsW = k(this.adsW, s.ads && !reloading ? 1 : 0, 3.4 / Math.max(0.05, s.adsTime || 0.25));
    this.dashW = k(this.dashW, s.dash ? 1 : 0, 25);
    this.root.visible = !s.hide;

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

    const low = s.lower || 0;
    const p = new THREE.Vector3().lerpVectors(this.base, this.adsPos, this.adsW);
    p.x += bx + this.sway.x + this.sprintW * 0.04;
    p.y += by + this.sway.y - this.sprintW * 0.06 - s.landDip * 0.04 - this.dashW * 0.05 - low * 0.32;
    p.z += this.kick + this.dashW * 0.08;
    this.root.position.copy(p);
    this.root.rotation.set(
      this.kickRot + this.sway.y * 2 - this.sprintW * 0.25 - low * 0.8,
      this.sway.x * 2 + this.sprintW * 0.7 + low * 0.3,
      this.sprintW * 0.35 - this.sway.x * 1.5,
    );

    // —— 换弹关键帧 ——
    const clip = s.reloadEmpty ? this.clipFull : this.clipTac;
    const f = reloading ? Math.min(1, s.reloadF) : 1;
    if (reloading) {
      if (f < this.prevF) this.prevF = -1;
      // 先推进 prevF 再派发事件，避免回调异常时每帧重复触发同一事件
      const prev = this.prevF;
      this.prevF = f;
      for (const [ef, name] of clip.events) {
        if (prev < ef && f >= ef) this._event(name);
      }
    } else this.prevF = -1;
    const C = reloading ? clip : this.clipFull;
    const ff = reloading ? f : 1;
    const gr = C.gunRot.at(ff), gp = C.gunPos.at(ff);
    this.gun.position.set(gp[0], gp[1], gp[2]);
    this.gun.rotation.set(gr[0], gr[1], gr[2]);
    const mo = C.magOff.at(ff), M0 = r.magPos, MH = r.magHand;
    this.mag.position.set(M0[0] + mo[0], M0[1] + mo[1], M0[2] + mo[2]);
    this.mag.rotation.x = r.magRot + mo[3];
    this.mag.visible = !(reloading && ff > C.hidden[0] && ff < C.hidden[1]);
    const hw = C.handW.at(ff)[0], hp = C.hand.at(ff), hr = C.handRot.at(ff);
    this.lh.position.set(
      hp[0] + (this.mag.position.x + MH[0] - hp[0]) * hw,
      hp[1] + (this.mag.position.y + MH[1] - hp[1]) * hw,
      hp[2] + (this.mag.position.z + MH[2] - hp[2]) * hw,
    );
    this.lh.rotation.set(hr[0], hr[1], hr[2]);
    const charge = C.bolt.at(ff)[0] * r.chargeTravel;
    const locked = r.slideLock && s.ammo <= 0 && !reloading ? r.chargeTravel : 0; // 手枪空仓挂机
    if (this.bolt) this.bolt.position.z = this.boltZ0 + Math.max(charge, this.boltFire * r.boltFire, locked);
    if (this.handle) this.handle.position.z = this.handleZ0 + Math.max(charge, r.handleReciprocates ? this.boltFire * r.boltFire : 0);

    if (r.ammoScreen) {
      const ammoKey = reloading ? -2 : s.ammo;
      if (ammoKey !== this.shownAmmo) { this.shownAmmo = ammoKey; this._drawAmmo(s.ammo, reloading); }
    }

    this.flashT -= dt;
    if (this.flashT <= 0) this.flash.visible = false;
    this.muzzle.getWorldPosition(this.flashLight.position);
    this.flashLight.intensity = this.flashT > 0 ? 6 * Math.min(1, (this.flashK || 1) * r.flashScale * 1.5) : 0;

    if (r.heatMat) {
      this.heat = Math.max(0, this.heat - dt * 0.18);
      r.heatMat.emissiveIntensity = Math.max(0, this.heat - 0.25) * 2.5;
    }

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
      data = { pos: this.mag.getWorldPosition(new THREE.Vector3()), ...this.rig.magDebris };
    }
    if (this.onEvent) this.onEvent(name, data);
  }
}
