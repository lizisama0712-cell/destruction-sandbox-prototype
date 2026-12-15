// 手持重型机炮：连续射击、弹匣/换弹、扩散、后坐力，以及可见的爆炸弹丸。
import * as THREE from 'three';
import { CFG } from './config.js';

const DEG = Math.PI / 180;
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);

export class Projectiles {
  constructor(scene, world, onHit) {
    this.world = world;
    this.onHit = onHit;
    this.active = [];
    this.pool = [];
    const geo = new THREE.BoxGeometry(0.09, 0.09, 1);
    geo.translate(0, 0, -0.5); // 弹头在原点，尾迹向后延伸
    this.mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.4, 0.9), toneMapped: true });
    this.geo = geo;
    const gc = document.createElement('canvas');
    gc.width = gc.height = 64;
    const g = gc.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,240,200,1)'); grd.addColorStop(0.3, 'rgba(255,170,60,0.6)'); grd.addColorStop(1, 'rgba(255,120,20,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(gc);
    this.glowMat = new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.scene = scene;
    this.fired = 0;
  }

  _get() {
    let p = this.pool.pop();
    if (!p) {
      const mesh = new THREE.Mesh(this.geo, this.mat);
      const glow = new THREE.Sprite(this.glowMat);
      glow.scale.set(0.7, 0.7, 1);
      mesh.add(glow);
      p = { mesh, glow, pos: new THREE.Vector3(), vel: new THREE.Vector3(), off: new THREE.Vector3(), life: 0, traveled: 0 };
      this.scene.add(mesh);
    }
    p.mesh.visible = true;
    return p;
  }

  spawn(origin, dir, visualOffset) {
    const p = this._get();
    p.pos.copy(origin);
    p.vel.copy(dir).multiplyScalar(CFG.weapon.projectileSpeed);
    p.off.copy(visualOffset);
    p.life = 0;
    p.traveled = 0;
    this.active.push(p);
    this.fired++;
    this._place(p);
  }

  _place(p) {
    const fade = Math.max(0, 1 - p.traveled / 9);
    p.mesh.position.copy(p.pos).addScaledVector(p.off, fade);
    _f.copy(p.vel).normalize();
    p.mesh.quaternion.setFromUnitVectors(Z, _f);
    p.mesh.scale.set(1, 1, Math.max(0.05, Math.min(2.2, p.traveled * 0.8)));
    p.glow.scale.setScalar(p.traveled < 0.5 ? 0.3 : 0.7);
  }

  update(dt) {
    const W = CFG.weapon;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const p = this.active[i];
      p.life += dt;
      p.vel.y -= W.projectileGravity * dt;
      const step = p.vel.length() * dt;
      _f.copy(p.vel).normalize();
      const hit = this.world.raycast(p.pos, _f, step);
      if (hit || p.life > W.projectileLife) {
        if (hit) this.onHit(hit, _f.clone());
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

export class Weapon {
  constructor(game) {
    this.game = game;
    this.cooldown = 0;
    this.ammo = CFG.weapon.magazineSize;
    this.reloading = false;
    this.reloadT = 0;
    this.bloom = 0;
    this.spread = CFG.weapon.spreadBase;
    this.shots = 0;
    this.reloadEmpty = false;
    this.reloadDur = CFG.weapon.reloadTime;
  }

  // 空仓换弹（含拉机柄，较慢）/ 战术换弹（膛内还有一发，较快，结束后 = 弹匣 + 1）
  startReload() {
    const W = CFG.weapon;
    const full = W.magazineSize + (W.chamberRound ? 1 : 0);
    if (this.reloading || this.ammo >= full) return;
    this.reloading = true;
    this.reloadT = 0;
    this.reloadEmpty = this.ammo <= 0;
    this.reloadDur = this.reloadEmpty ? W.reloadTime : W.tacticalReloadTime;
  }

  update(dt, input, player) {
    const W = CFG.weapon;
    const trigger = input.btn(0);
    player.firing = false;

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

    this.cooldown -= dt;
    if (!trigger && this.cooldown < 0) this.cooldown = 0;
    const canFire = !this.reloading && (W.infiniteAmmo || this.ammo > 0)
      && (CFG.player.fireWhileSprinting || !player.sprinting);
    if (trigger && !this.reloading && !W.infiniteAmmo && this.ammo <= 0) {
      if (input.btnPressed(0)) this.game.audio.empty();
      this.startReload();
    }
    let guard = 0;
    while (trigger && canFire && this.cooldown <= 0 && guard++ < 4) {
      this.fire(player);
      this.cooldown += 1 / W.fireRate;
      if (!W.infiniteAmmo && this.ammo <= 0) break;
    }
    if (trigger && canFire) player.firing = true;
  }

  fire(player) {
    const W = CFG.weapon;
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
    // 视觉起点：枪口在屏幕上的位置
    // 逻辑弹道从眼睛出发（保证准星指哪打哪、不会从墙里射出），
    // 显示位置从枪口开始，飞行约 9m 内逐渐并入真实弹道。
    const off = g.viewmodel.muzzleScreenOffset(g.camera, new THREE.Vector3()).multiplyScalar(1.1);
    g.projectiles.spawn(eye, dir, off);

    // 后坐力：一部分自动回正，一部分需要玩家自己压
    const rm = player.ads ? W.adsRecoilMul : 1;
    const kp = W.recoilPitch * DEG * rm * (0.85 + Math.random() * 0.3);
    const ky = (Math.random() * 2 - 1) * W.recoilYaw * DEG * rm;
    player.recoilPitch += kp * (1 - W.recoilKeep);
    player.recoilYaw += ky * (1 - W.recoilKeep);
    player.pitch = Math.min(89 * DEG, player.pitch + kp * W.recoilKeep);
    player.yaw += ky * W.recoilKeep;

    g.addTrauma(W.fireShake * (player.ads ? 0.5 : 1));
    g.viewmodel.onFire();
    g.audio.shot();
    g.fx.muzzleLight(eye.clone().add(off));
    g.hud.fireKick();
  }
}
