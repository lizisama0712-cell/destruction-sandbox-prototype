// 第一人称角色：移动、冲刺、跳跃、短距离快速位移、与场景碰撞。
import * as THREE from 'three';
import { CFG } from './config.js';

const EPS = 1e-4;
const RING = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.707, 0.707], [-0.707, 0.707], [0.707, -0.707], [-0.707, -0.707]];
const FEET = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
const DEG = Math.PI / 180;

function moveToward(cur, target, maxDelta) {
  const d = target - cur;
  return Math.abs(d) <= maxDelta ? target : cur + Math.sign(d) * maxDelta;
}

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = new THREE.Vector3(0, 0, 14); // 脚底位置
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.recoilPitch = 0; // 会回正的后坐力偏移
    this.recoilYaw = 0;
    this.grounded = false;
    this.sprinting = false;
    this.ads = false;
    this.firing = false;
    this.moving = false;
    this.wish = new THREE.Vector3();
    this.dash = { active: false, t: 0, cd: 0, dir: new THREE.Vector3(), speed: 0, airUsed: false, start: new THREE.Vector3(), lastDistance: 0, count: 0 };
    this.bobPhase = 0;
    this.stepIndex = 0;
    this.landDip = 0;
    this.events = []; // 'footstep' | 'land' | 'dashStart' | 'dashEnd' | 'jump'
    this.speedMul = 1;     // 由当前武器决定（轻武器更快）
    this.adsSensScale = 1; // 倍镜放大时降低开镜灵敏度
    this._q = [];
  }

  get eye() { return new THREE.Vector3(this.pos.x, this.pos.y + CFG.player.eyeHeight, this.pos.z); }
  horizSpeed() { return Math.hypot(this.vel.x, this.vel.z); }

  update(dt, input) {
    const P = CFG.player, D = CFG.dash;
    this.events.length = 0;

    // —— 视角 ——
    const sens = P.mouseSensitivity * (this.ads ? P.adsSensitivityMul * this.adsSensScale : 1);
    this.yaw -= input.mouseDX * sens;
    this.pitch -= input.mouseDY * sens * (P.invertY ? -1 : 1);
    this.pitch = Math.max(-89 * DEG, Math.min(89 * DEG, this.pitch));
    const rr = Math.min(1, CFG.weapon.recoilRecovery * dt);
    this.recoilPitch -= this.recoilPitch * rr;
    this.recoilYaw -= this.recoilYaw * rr;

    // —— 输入方向 ——
    const f = (input.down('KeyW') ? 1 : 0) - (input.down('KeyS') ? 1 : 0);
    const s = (input.down('KeyD') ? 1 : 0) - (input.down('KeyA') ? 1 : 0);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    this.wish.set(-sy * f + cy * s, 0, -cy * f - sy * s);
    if (this.wish.lengthSq() > 0) this.wish.normalize();
    this.moving = this.wish.lengthSq() > 0;

    this.ads = input.btn(2) && !this.dash.active;
    const wantSprint = input.down('ShiftLeft') || input.down('ShiftRight');
    this.sprinting = wantSprint && !this.ads && (!P.sprintRequiresForward || f > 0)
      && (P.fireWhileSprinting || !this.firing);

    let speed = this.sprinting ? P.sprintSpeed : this.ads ? P.adsSpeed : P.walkSpeed;
    if (f < 0) speed *= P.backwardMul;
    if (this.firing && !this.sprinting) speed *= P.firingSpeedMul;
    speed *= this.speedMul;
    this.targetSpeed = speed;

    // —— 快速位移 ——
    this.dash.cd = Math.max(0, this.dash.cd - dt);
    const dashKey = input.justPressed('KeyQ') || input.btnPressed(3) || input.btnPressed(4);
    if (dashKey && !this.dash.active && this.dash.cd <= 0 && (this.grounded || (D.allowInAir && !this.dash.airUsed))) {
      this.startDash();
    }

    // —— 攀爬 / 翻越（贴着障碍按空格，或在空中按住前进撞到边缘）——
    if (this.mantle) { this._updateMantle(dt); return; }
    if (!this.dash.active && f > 0) {
      const want = input.justPressed('Space') || (!this.grounded && this.vel.y < 2);
      if (want && this._tryMantle()) { this._updateMantle(0); return; }
    }

    if (this.dash.active) {
      // 最后一帧只走剩余时间，保证位移距离精确等于 distance；dt 为 0 时防止 0/0 产生 NaN
      const use = Math.min(dt, Math.max(0, D.duration - this.dash.t));
      this.dash.t += dt;
      const k = dt > 1e-6 ? use / dt : 0;
      this.vel.x = this.dash.dir.x * this.dash.speed * k;
      this.vel.z = this.dash.dir.z * this.dash.speed * k;
      this.vel.y = 0;
    } else {
      // —— 常规移动（加速度模型，起步快、停得住）——
      const tx = this.wish.x * speed, tz = this.wish.z * speed;
      const acc = this.grounded ? (this.moving ? P.groundAccel : P.groundFriction) : P.airAccel;
      // 按向量整体逼近，避免斜向时手感不一致
      const dx = tx - this.vel.x, dz = tz - this.vel.z;
      const dl = Math.hypot(dx, dz);
      const step = acc * dt;
      if (dl <= step) { this.vel.x = tx; this.vel.z = tz; }
      else { this.vel.x += dx / dl * step; this.vel.z += dz / dl * step; }

      if (input.justPressed('Space') && this.grounded) {
        this.vel.y = P.jumpVelocity;
        this.grounded = false;
        this.events.push('jump');
      }
      this.vel.y -= P.gravity * dt;
    }

    // —— 带碰撞的位移（分段，避免高速穿模，并防止极端速度造成单帧循环过大）——
    if (!Number.isFinite(this.vel.x) || !Number.isFinite(this.vel.y) || !Number.isFinite(this.vel.z)) this.vel.set(0, 0, 0);
    const wasGrounded = this.grounded;
    const fallSpeed = this.vel.y;
    const disp = Math.hypot(this.vel.x, this.vel.y, this.vel.z) * dt;
    const n = Number.isFinite(disp) ? Math.min(64, Math.max(1, Math.ceil(disp / 0.08))) : 1;
    const sdt = dt / n;
    this.grounded = false;
    let blocked = false;
    for (let i = 0; i < n; i++) {
      blocked = this._moveAxis(0, this.vel.x * sdt, wasGrounded || this.dash.active) || blocked;
      blocked = this._moveAxis(2, this.vel.z * sdt, wasGrounded || this.dash.active) || blocked;
      this._moveAxis(1, this.vel.y * sdt, false);
      this._terrainResolve(wasGrounded);
    }
    if (this.dash.active) this.grounded = this.grounded || wasGrounded;

    if (this.dash.active && this.dash.t >= D.duration - 1e-6) this.endDash();

    if (this.grounded) {
      this.dash.airUsed = false;
      if (!wasGrounded && fallSpeed < -5) {
        this.landDip = Math.min(1, -fallSpeed / 16);
        this.events.push('land');
      }
    }

    // —— 头部晃动与脚步 ——
    const hs = this.horizSpeed();
    if (this.grounded && hs > 0.5 && !this.dash.active) {
      this.bobPhase += hs * dt * CFG.camera.headBobFreq;
      const si = Math.floor(this.bobPhase / Math.PI);
      if (si !== this.stepIndex) { this.stepIndex = si; this.events.push('footstep'); }
    }
    this.landDip = Math.max(0, this.landDip - dt * 4);
  }

  _tryMantle() {
    const P = CFG.player;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const p = this.pos;
    const probe = P.radius + 0.12;
    // 前方必须被挡住
    if (!this._overlapAny(p.x + fx * 0.12, p.y + 0.05, p.z + fz * 0.12)) return false;
    for (let h = 0.25; h <= P.mantleHeight + 1e-6; h += 0.05) {
      const y = p.y + h;
      const tx = p.x + fx * probe, tz = p.z + fz * probe;
      if (!this._overlapAny(p.x, y, p.z) && !this._overlapAny(tx, y, tz)) {
        this.mantle = { t: 0, from: p.clone(), to: new THREE.Vector3(tx, y + 0.02, tz), dir: new THREE.Vector3(fx, 0, fz) };
        this.vel.set(0, 0, 0);
        this.events.push('mantle');
        return true;
      }
    }
    return false;
  }

  _updateMantle(dt) {
    const m = this.mantle, P = CFG.player;
    m.t += dt;
    const k = Math.min(1, m.t / P.mantleTime);
    const ky = Math.min(1, k / 0.65), kx = Math.max(0, (k - 0.45) / 0.55); // 先抬升，后前移
    const ey = ky * ky * (3 - 2 * ky), ex = kx * kx * (3 - 2 * kx);
    this.pos.set(m.from.x + (m.to.x - m.from.x) * ex, m.from.y + (m.to.y - m.from.y) * ey, m.from.z + (m.to.z - m.from.z) * ex);
    this.grounded = false;
    if (k >= 1) {
      this.mantle = null;
      this.grounded = true;
      this.vel.set(m.dir.x * 2.5, 0, m.dir.z * 2.5);
      this.landDip = 0.4;
      this.events.push('land');
    }
  }

  startDash() {
    const D = CFG.dash;
    const d = this.dash;
    if (this.wish.lengthSq() > 0) d.dir.copy(this.wish);
    else d.dir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    d.active = true;
    d.t = 0;
    d.speed = D.distance / Math.max(0.01, D.duration);
    d.start.copy(this.pos);
    if (!this.grounded) d.airUsed = true;
    d.count++;
    // 相对视角的左右分量，用于镜头侧倾
    d.side = d.dir.x * Math.cos(this.yaw) - d.dir.z * Math.sin(this.yaw);
    this.events.push('dashStart');
  }

  endDash() {
    const D = CFG.dash;
    const d = this.dash;
    d.active = false;
    d.cd = D.cooldown;
    d.lastDistance = Math.hypot(this.pos.x - d.start.x, this.pos.z - d.start.z);
    const keep = (this.targetSpeed || CFG.player.walkSpeed) * D.exitSpeedMul;
    this.vel.x = d.dir.x * keep;
    this.vel.z = d.dir.z * keep;
    this.events.push('dashEnd');
  }

  _overlapAny(x, y, z) {
    const r = CFG.player.radius, h = CFG.player.height;
    const list = this.world.queryBox(x - r, y, z - r, x + r, y + h, z + r, this._q);
    for (const c of list) {
      if (x - r < c.max[0] - EPS && x + r > c.min[0] + EPS && y < c.max[1] - EPS && y + h > c.min[1] + EPS
        && z - r < c.max[2] - EPS && z + r > c.min[2] + EPS) return true;
    }
    return this._terrainBody(x, y, z);
  }

  // —— 地形碰撞（SDF）——
  // 身体（膝盖以上）进入地形 → 水平方向被挡住
  _terrainBody(x, y, z) {
    const T = this.world.terrain, P = CFG.player;
    const r = P.radius * 0.9;
    for (const hy of [P.stepHeight + 0.05, P.height * 0.55, P.height - 0.08]) {
      if (T.sample(x, y + hy, z) > 0) return true;
      for (const [ox, oz] of RING) if (T.sample(x + ox * r, y + hy, z + oz * r) > 0) return true;
    }
    return false;
  }

  // 脚下进入地形 → 向上推出（可走坡、可上小坎）；贴地时向下吸附（下坡不弹跳）；头顶撞地形 → 停止上升
  _terrainResolve(wasGrounded) {
    const T = this.world.terrain, P = CFG.player, p = this.pos;
    const r = P.radius * 0.6;
    const feet = () => {
      let m = -Infinity;
      for (const [ox, oz] of FEET) m = Math.max(m, T.sample(p.x + ox * r, p.y, p.z + oz * r));
      return m;
    };
    let pen = feet();
    if (pen > 0) {
      for (let it = 0; it < 3 && pen > 0.001; it++) { p.y += pen + 0.001; pen = feet(); }
      if (this.vel.y < 0) this.vel.y = 0;
      this.grounded = true;
    } else if (pen > -0.03 && this.vel.y <= 0) {
      this.grounded = true;
    } else if (wasGrounded && !this._onBox && this.vel.y <= 0 && !this.dash.active && pen > -P.stepHeight * 0.6) {
      p.y += pen; this.vel.y = 0; this.grounded = true;
    }
    if (this.vel.y > 0) {
      const hs = T.sample(p.x, p.y + P.height, p.z);
      if (hs > 0) { p.y -= hs; this.vel.y = 0; }
    }
  }

  // 沿单轴移动并解决碰撞；返回是否被阻挡
  _moveAxis(axis, delta, canStep) {
    if (delta === 0) return false;
    const r = CFG.player.radius, h = CFG.player.height;
    const p = this.pos;
    const np = [p.x, p.y, p.z];
    np[axis] += delta;
    if (axis === 1) this._onBox = false;
    const list = this.world.queryBox(np[0] - r, np[1], np[2] - r, np[0] + r, np[1] + h, np[2] + r, this._q);
    let hit = false;
    let stepTop = -Infinity;
    for (const c of list) {
      const ov = np[0] - r < c.max[0] && np[0] + r > c.min[0] && np[1] < c.max[1] && np[1] + h > c.min[1]
        && np[2] - r < c.max[2] && np[2] + r > c.min[2];
      if (!ov) continue;
      // 原位置已重叠的碰撞体忽略（防止卡死）
      const ov0 = p.x - r < c.max[0] - EPS && p.x + r > c.min[0] + EPS && p.y < c.max[1] - EPS && p.y + h > c.min[1] + EPS
        && p.z - r < c.max[2] - EPS && p.z + r > c.min[2] + EPS;
      if (ov0) continue;
      hit = true;
      if (axis === 1) {
        if (delta < 0) { np[1] = Math.max(np[1], c.max[1]); this.grounded = true; this._onBox = true; this.vel.y = Math.max(0, this.vel.y); }
        else { np[1] = Math.min(np[1], c.min[1] - h - EPS); this.vel.y = Math.min(0, this.vel.y); }
      } else {
        stepTop = Math.max(stepTop, c.max[1]);
        const ext = axis === 0 ? r : r;
        if (delta > 0) np[axis] = Math.min(np[axis], c.min[axis] - ext - EPS);
        else np[axis] = Math.max(np[axis], c.max[axis] + ext + EPS);
      }
    }
    // 地形挡住身体：这一轴不移动
    if (axis !== 1 && this._terrainBody(np[0], np[1], np[2])) { np[axis] = p[axis === 0 ? 'x' : 'z']; hit = true; }
    if (hit && axis !== 1 && canStep) {
      // 自动跨台阶
      const rise = stepTop - p.y;
      if (rise > 0 && rise <= CFG.player.stepHeight) {
        const tx = axis === 0 ? p.x + delta : p.x;
        const tz = axis === 2 ? p.z + delta : p.z;
        if (!this._overlapAny(tx, stepTop + EPS, tz)) {
          p.set(tx, stepTop + EPS, tz);
          this.grounded = true;
          return false;
        }
      }
    }
    p.set(np[0], np[1], np[2]);
    return hit;
  }

  knockback(from, strength) {
    const dx = this.pos.x - from.x, dz = this.pos.z - from.z;
    const dy = this.pos.y + 1 - from.y;
    const l = Math.hypot(dx, dy, dz) || 1;
    this.vel.x += dx / l * strength;
    this.vel.z += dz / l * strength;
    this.vel.y += Math.max(0, dy / l) * strength * 0.6;
    this.grounded = false;
  }
}
