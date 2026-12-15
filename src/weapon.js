// 武器系统：4 个武器槽位、切枪、全自动/半自动、弹匣/换弹、扩散、后坐力，以及可见弹丸。
// 每把枪的数值 = 基础数值（config.js）× 配件修正（attachments.js）。
import * as THREE from 'three';
import { CFG } from './config.js';
import { GUNS, WEAPON_ORDER } from './guns.js';
import { computeStats, loadLoadout, saveLoadout } from './attachments.js';

const DEG = Math.PI / 180;
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);

function glowTex() {
  const gc = document.createElement('canvas');
  gc.width = gc.height = 64;
  const g = gc.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,240,200,1)'); grd.addColorStop(0.3, 'rgba(255,170,60,0.6)'); grd.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(gc);
}

export class Projectiles {
  // raycast(o, dir, maxT) → hit | null；onHit(hit, dir, shot)
  constructor(scene, raycast, onHit) {
    this.raycast = raycast;
    this.onHit = onHit;
    this.active = [];
    this.pool = [];
    const geo = new THREE.BoxGeometry(0.09, 0.09, 1);
    geo.translate(0, 0, -0.5); // 弹头在原点，尾迹向后延伸
    this.geo = geo;
    this.matCannon = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.4, 0.9) });
    this.matBullet = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.6, 1.3) });
    this.glowMat = new THREE.SpriteMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.scene = scene;
    this.fired = 0;
  }

  _get() {
    let p = this.pool.pop();
    if (!p) {
      const mesh = new THREE.Mesh(this.geo, this.matCannon);
      const glow = new THREE.Sprite(this.glowMat);
      mesh.add(glow);
      p = { mesh, glow, pos: new THREE.Vector3(), vel: new THREE.Vector3(), off: new THREE.Vector3(), life: 0, traveled: 0, shot: null };
      this.scene.add(mesh);
    }
    p.mesh.visible = true;
    return p;
  }

  spawn(origin, dir, visualOffset, shot) {
    const p = this._get();
    p.shot = shot;
    p.pos.copy(origin);
    p.vel.copy(dir).multiplyScalar(shot.speed);
    p.off.copy(visualOffset);
    p.life = 0;
    p.traveled = 0;
    p.mesh.material = shot.explosive ? this.matCannon : this.matBullet;
    this.active.push(p);
    this.fired++;
    this._place(p);
  }

  _place(p) {
    const big = p.shot.explosive;
    const fade = Math.max(0, 1 - p.traveled / 9);
    p.mesh.position.copy(p.pos).addScaledVector(p.off, fade);
    _f.copy(p.vel).normalize();
    p.mesh.quaternion.setFromUnitVectors(Z, _f);
    const w = big ? 1 : 0.28;
    p.mesh.scale.set(w, w, Math.max(0.05, Math.min(big ? 2.2 : 3.2, p.traveled * 0.8)));
    p.glow.scale.setScalar(big ? (p.traveled < 0.5 ? 0.3 : 0.7) : 0.22);
  }

  update(dt) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const p = this.active[i];
      p.life += dt;
      p.vel.y -= p.shot.gravity * dt;
      const step = p.vel.length() * dt;
      _f.copy(p.vel).normalize();
      const hit = this.raycast(p.pos, _f, step);
      if (hit || p.life > p.shot.life) {
        if (hit) this.onHit(hit, _f.clone(), p.shot);
        p.mesh.visible = false;
        this.pool.push(p);
        this.active.splice(i, 1);
        continue;
      }
      p.pos.addScaledVector(_f, step);
      p.traveled += step;
      this._place(p);
    }
  }
}

const SLOT_KEY = 'destruction-proto-slots-v1';
export const SLOT_COUNT = 4;

export class Weapon {
  constructor(game) {
    this.game = game;
    this.guns = {};
    for (const id of WEAPON_ORDER) {
      const att = loadLoadout(id);
      this.guns[id] = { id, att, ammo: computeStats(id, att).magazineSize, mode: GUNS[id].modes[0] };
    }
    let slots = null;
    try { slots = JSON.parse(localStorage.getItem(SLOT_KEY) || 'null'); } catch { slots = null; }
    if (!Array.isArray(slots) || slots.length !== SLOT_COUNT || slots.some((s) => !GUNS[s])) slots = ['hc30', 'ar', 'ak', 'smg'];
    this.slots = slots;
    this.slotIdx = 0;
    this.cooldown = 0;
    this.reloading = false;
    this.reloadT = 0;
    this.reloadEmpty = false;
    this.reloadDur = 1;
    this.bloom = 0;
    this.shots = 0;
    this.switching = null;
    this.lower = 0;
    this.st = computeStats(this.id, this.cur.att);
    this.spread = this.st.spreadBase;
  }

  get id() { return this.slots[this.slotIdx]; }
  get cur() { return this.guns[this.id]; }
  get ammo() { return this.cur.ammo; }
  set ammo(v) { this.cur.ammo = v; }
  get def() { return GUNS[this.id]; }

  _cancelReload() { this.reloading = false; this.reloadT = 0; }

  selectSlot(i) {
    if (i < 0 || i >= SLOT_COUNT) return;
    if (this.switching) { this.switching.to = i; return; }
    if (i === this.slotIdx) return;
    this._cancelReload();
    const next = computeStats(this.slots[i], this.guns[this.slots[i]].att);
    this.switching = { to: i, t: 0, out: this.st.drawTime * 0.45, inn: next.drawTime, swapped: false };
    this.game.audio.weaponSwitch();
  }

  // 改装界面用：立即切到某个槽位（无动画）
  instantSlot(i) {
    this._cancelReload();
    this.switching = null; this.lower = 0;
    this.slotIdx = i;
    this.game.onWeaponChanged();
  }

  // 把某把武器放进槽位；如果它已经在别的槽位，两个槽位互换
  setSlotWeapon(slot, id) {
    const other = this.slots.indexOf(id);
    if (other >= 0) this.slots[other] = this.slots[slot];
    this.slots[slot] = id;
    try { localStorage.setItem(SLOT_KEY, JSON.stringify(this.slots)); } catch { /* 忽略 */ }
    this._cancelReload();
    this.game.onWeaponChanged();
  }

  setAttachment(id, slot, attId) {
    const g = this.guns[id];
    if (attId) g.att[slot] = attId; else delete g.att[slot];
    saveLoadout(id, g.att);
    const st = computeStats(id, g.att);
    g.ammo = Math.min(g.ammo, st.magazineSize + (st.chamberRound ? 1 : 0));
    if (id === this.id) { this._cancelReload(); this.game.onWeaponChanged(); }
  }

  // 空仓换弹（含拉机柄，较慢）/ 战术换弹（膛内还有一发，较快，结束后 = 弹匣 + 1）
  startReload() {
    const W = this.st;
    const full = W.magazineSize + (W.chamberRound ? 1 : 0);
    if (this.reloading || this.switching || this.ammo >= full) return;
    this.reloading = true;
    this.reloadT = 0;
    this.reloadEmpty = this.ammo <= 0;
    this.reloadDur = Math.max(0.1, this.reloadEmpty ? W.reloadTime : W.tacticalReloadTime);
  }

  update(dt, input, player) {
    let W = this.st = computeStats(this.id, this.cur.att);
    player.speedMul = W.moveMul;
    player.adsSensScale = W.adsFov / CFG.camera.adsFov;
    player.firing = false;

    for (let i = 0; i < SLOT_COUNT; i++) if (input.justPressed('Digit' + (i + 1))) this.selectSlot(i);
    if (input.wheel) this.selectSlot((((this.switching ? this.switching.to : this.slotIdx) + Math.sign(input.wheel)) % SLOT_COUNT + SLOT_COUNT) % SLOT_COUNT);
    if (input.justPressed('KeyV') && this.def.modes.length > 1) {
      const m = this.def.modes;
      this.cur.mode = m[(m.indexOf(this.cur.mode) + 1) % m.length];
      this.game.audio.modeSwitch();
    }

    // 切枪：先放下，换模型，再抬起
    if (this.switching) {
      const s = this.switching;
      s.t += dt;
      if (!s.swapped && s.t >= s.out) {
        s.swapped = true;
        this.slotIdx = s.to;
        this.game.onWeaponChanged();
        W = this.st = computeStats(this.id, this.cur.att);
      }
      this.lower = !s.swapped ? Math.min(1, s.t / s.out) : Math.max(0, 1 - (s.t - s.out) / s.inn);
      if (s.swapped && s.t >= s.out + s.inn) { this.switching = null; this.lower = 0; }
    }

    if (input.justPressed('KeyR')) this.startReload();
    if (this.reloading) {
      this.reloadT += dt;
      if (this.reloadT >= this.reloadDur) {
        this.reloading = false;
        this.ammo = W.magazineSize + (!this.reloadEmpty && W.chamberRound ? 1 : 0);
      }
    }

    // 扩散 = 基础 + 移动状态 + 连射累积
    const hs = player.horizSpeed();
    let target = W.spreadBase;
    if (!player.grounded) target += W.spreadAir;
    else if (player.sprinting) target += W.spreadSprint;
    else target += W.spreadMove * Math.min(1, hs / CFG.player.walkSpeed);
    this.bloom = Math.max(0, this.bloom - W.spreadRecovery * dt);
    this.spread = Math.min(W.spreadMax, (target + this.bloom)) * (player.ads ? W.adsSpreadMul : 1);

    const semi = this.cur.mode === 'semi';
    const trigger = semi ? input.btnPressed(0) : input.btn(0);
    this.cooldown -= dt;
    if (!input.btn(0) && !input.btnPressed(0) && this.cooldown < 0) this.cooldown = 0;
    const ready = !this.reloading && !this.switching;
    const canFire = ready && (W.infiniteAmmo || this.ammo > 0) && (CFG.player.fireWhileSprinting || !player.sprinting);
    if (trigger && ready && !W.infiniteAmmo && this.ammo <= 0) {
      if (input.btnPressed(0)) this.game.audio.empty();
      this.startReload();
    }
    let guard = 0;
    while (trigger && canFire && this.cooldown <= 0 && guard++ < (semi ? 1 : 4)) {
      this.fire(player, W);
      this.cooldown += 1 / Math.max(0.1, W.fireRate);
      if (!W.infiniteAmmo && this.ammo <= 0) break;
    }
    if ((semi ? input.btn(0) : trigger) && canFire) player.firing = true;
  }

  fire(player, W) {
    const g = this.game;
    if (!W.infiniteAmmo) this.ammo--;
    this.shots++;
    this.bloom += W.spreadPerShot;

    // 视线方向（含后坐力偏移）+ 随机扩散
    const pitch = player.pitch + player.recoilPitch, yaw = player.yaw + player.recoilYaw;
    const cp = Math.cos(pitch);
    _f.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    _r.set(Math.cos(yaw), 0, -Math.sin(yaw));
    _u.crossVectors(_r, _f);
    const a = Math.random() * Math.PI * 2;
    const s = Math.tan(this.spread * DEG * Math.random());
    const dir = _f.clone().addScaledVector(_r, Math.cos(a) * s).addScaledVector(_u, Math.sin(a) * s).normalize();

    const eye = player.eye;
    // 逻辑弹道从眼睛出发（准星指哪打哪），显示位置从枪口开始，约 9 米内并入真实弹道
    const off = g.viewmodel.muzzleScreenOffset(g.camera, new THREE.Vector3()).multiplyScalar(1.1);
    g.projectiles.spawn(eye, dir, off, {
      weapon: this.id, weaponName: GUNS[this.id].name, explosive: W.explosive,
      speed: W.projectileSpeed, gravity: W.projectileGravity, life: W.projectileLife,
      damage: W.damage, penetration: W.penetration, armorDamage: W.armorDamage, headMul: W.headMul, limbMul: W.limbMul,
      brickDamage: W.brickDamage, brickSplash: W.brickSplash || 0, craterRadius: W.craterRadius, impactFx: W.impactFx,
    });

    // 后坐力：一部分自动回正，一部分需要玩家自己压
    const rm = player.ads ? W.adsRecoilMul : 1;
    const kp = W.recoilPitch * DEG * rm * (0.85 + Math.random() * 0.3);
    const ky = (Math.random() * 2 - 1) * W.recoilYaw * DEG * rm;
    player.recoilPitch += kp * (1 - W.recoilKeep);
    player.recoilYaw += ky * (1 - W.recoilKeep);
    player.pitch = Math.min(89 * DEG, player.pitch + kp * W.recoilKeep);
    player.yaw += ky * W.recoilKeep;

    g.addTrauma(W.fireShake * (player.ads ? 0.5 : 1));
    g.viewmodel.onFire(W);
    g.audio.shot(GUNS[this.id].sound, W.suppressed, W.loudness);
    if (!W.suppressed) g.fx.muzzleLight(eye.clone().add(off), Math.min(1, W.impactFx * 2 + 0.3) * W.flashMul);
    g.hud.fireKick();
  }
}
