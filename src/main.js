// 入口：组装各模块、主循环、镜头、暂停/开始。
import * as THREE from 'three';
import { CFG } from './config.js';
import { MATERIALS } from './materials.js';
import { Input } from './input.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Effects } from './effects.js';
import { AudioSys } from './audio.js';
import { ViewModel } from './viewmodel.js';
import { Projectiles, Weapon } from './weapon.js';
import { HUD } from './hud.js';
import { TuningPanel } from './tuning.js';
import { TargetSystem } from './targets.js';
import { Gunsmith } from './gunsmith.js';
import { GUNS } from './guns.js';

const DEG = Math.PI / 180;
const rand = (a, b) => a + Math.random() * (b - a);

class Game {
  constructor() {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, CFG.graphics.pixelRatioMax));
    r.setSize(innerWidth, innerHeight);
    r.shadowMap.enabled = CFG.graphics.shadows;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.autoClear = false;
    r.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      console.error('WebGL 上下文丢失');
    });
    document.getElementById('game').appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CFG.camera.fov, innerWidth / innerHeight, 0.05, 400);
    this.camera.rotation.order = 'YXZ';

    this.world = new World(this.scene);
    // 手电（F 开关）+ 地下自动补光，保证隧道里看得见
    this.flashlight = new THREE.SpotLight(0xfff1d6, 0, 35, 0.42, 0.45, 1.6);
    this.flashlightOn = false;
    this.scene.add(this.flashlight, this.flashlight.target);
    this.caveFill = new THREE.PointLight(0xffe2c0, 0, 9, 1.5);
    this.scene.add(this.caveFill);
    this.underground = 0;
    this.fx = new Effects(this.scene, this.world);
    this.audio = new AudioSys();
    this.input = new Input(r.domElement);
    this.player = new Player(this.world);
    this.viewmodel = new ViewModel(r);
    this.viewmodel.onEvent = (name, data) => this.onReloadEvent(name, data);
    this.targets = new TargetSystem(this.scene, this.world, this.fx);
    this.targets.onEvent = (type, data) => this.onTargetEvent(type, data);
    this.projectiles = new Projectiles(this.scene, (o, d, t) => this.raycastAll(o, d, t), (hit, dir, shot) => this.onProjectileHit(hit, dir, shot));
    this.hud = new HUD();
    this.weapon = new Weapon(this);
    this.viewmodel.setRig(this.weapon.id, this.weapon.cur.att);
    this.gunsmith = new Gunsmith(this);
    this.gunsmith.onClose = () => { if (!this.input.freeLook) this.input.requestLock(); };
    this.tuning = new TuningPanel((key) => this.onConfigChange(key));
    this.tuning.onClose = () => { if (!this.input.freeLook) this.input.requestLock(); };

    this.world.onBrickDestroyed = (b, point) => this.onBrickDestroyed(b, point);

    this.trauma = 0;
    this.time = 0;
    this.fovPunch = 0;
    this.dashFx = 0;
    this.running = false;
    this.stats = { explosions: 0, bulletHits: 0, bodyHits: 0, kills: 0, bricksDestroyed: 0, bricksDetached: 0, craters: 0, frames: 0, magsDropped: 0 };
    this.clock = new THREE.Clock();
    this._fwd = new THREE.Vector3();

    addEventListener('resize', () => this.resize());
    this.resize();
    this._setupOverlay();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  _setupOverlay() {
    const ov = document.getElementById('overlay');
    const start = () => {
      if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
      this.input.imeWarn = false;
      this.audio.init();
      this.input.requestLock();
    };
    document.getElementById('start-btn').addEventListener('click', start);
    this.renderer.domElement.addEventListener('click', () => { if (!this.input.locked && !this.input.freeLook) start(); });
    document.addEventListener('pointerlockchange', () => {
      if (this.input.locked) {
        this.running = true;
        ov.style.display = 'none';
        if (this.tuning.open) this.tuning.toggle(false);
        if (this.gunsmith.open) this.gunsmith.toggle(false);
      } else if (!this.tuning.open && !this.gunsmith.open && !this.input.freeLook) {
        this.running = false;
        ov.style.display = 'flex';
        document.getElementById('start-btn').textContent = '继续';
      }
    });
    document.addEventListener('pointerlockerror', () => {
      // 某些内嵌浏览器不支持指针锁定：退化为自由鼠标模式，保证仍可游玩
      this.input.freeLook = true;
      this.running = true;
      ov.style.display = 'none';
      document.getElementById('nolock').style.display = 'block';
    });
    addEventListener('keydown', (e) => {
      if (e.code === 'KeyF' && !e.repeat && this.running) this.flashlightOn = !this.flashlightOn;
      if (e.code === 'KeyB' && !e.repeat && (this.running || this.gunsmith.open)) {
        const open = !this.gunsmith.open;
        if (open && this.tuning.open) this.tuning.toggle(false);
        this.gunsmith.toggle(open);
        if (open) document.exitPointerLock?.();
        else if (!this.input.freeLook) this.input.requestLock();
      }
      if (e.code === 'Escape' && this.gunsmith.open) { this.gunsmith.toggle(false); if (!this.input.freeLook) this.input.requestLock(); }
      if (e.code === 'Digit0' && !e.repeat && this.running && !this.gunsmith.open) this.reviveTarget();
      if (e.code === 'KeyT' && !e.repeat) {
        if (this.gunsmith.open) this.gunsmith.toggle(false);
        const open = !this.tuning.open;
        this.tuning.toggle(open);
        if (open) document.exitPointerLock?.();
        else if (!this.input.freeLook) this.input.requestLock();
      }
    });
  }

  start() { // 测试用：不需要指针锁定直接运行
    this.running = true;
    document.getElementById('overlay').style.display = 'none';
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.viewmodel.camera.aspect = innerWidth / innerHeight;
    this.viewmodel.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
  }

  onConfigChange(key) {
    if (key === 'graphics.shadows') {
      this.renderer.shadowMap.enabled = CFG.graphics.shadows;
      this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    }
    if (key === 'graphics.pixelRatioMax') {
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, CFG.graphics.pixelRatioMax));
      this.resize();
    }
    if (key && (key.startsWith('weapon.magazineSize') || key.includes('.magazineSize'))) this.weapon.ammo = Math.min(this.weapon.ammo, this.weapon.st.magazineSize + 1);
  }

  // 武器切换 / 改装后：重建枪模
  onWeaponChanged() {
    if (this.gunsmith && this.gunsmith.open) return;
    this.viewmodel.setRig(this.weapon.id, this.weapon.cur.att);
  }

  // 世界 + 人形靶 + 脱落肢体，取最近的命中
  raycastAll(o, d, maxT) {
    let hit = this.world.raycast(o, d, maxT);
    const lim = hit ? hit.t : maxT;
    const th = this.targets.raycast(o, d, lim);
    if (th) hit = th;
    const dh = this.fx.debris.raycastTagged(o, d, hit ? hit.t : maxT);
    if (dh) hit = dh;
    return hit;
  }

  reviveTarget() {
    this.camera.getWorldDirection(this._fwd);
    const d = this.targets.reviveAt(this.camera.position, this._fwd);
    if (d) { this.hud.killFeed(`${d.name} 已复活`, 'rv'); this.hud.showTarget(); this.audio.confirm('revive'); }
  }

  onTargetEvent(type, { target, armor, part }) {
    if (type === 'armorBroken') { this.hud.killFeed(`击碎 ${target.name} 的${armor.label}`, 'ab'); this.audio.confirm('armorBreak'); }
    else if (type === 'partBroken') this.hud.killFeed(`${target.name} · ${part.label}被打断`, 'pb');
    else if (type === 'kill') { this.stats.kills++; this.hud.killFeed(`击杀 ${target.name}`, 'kl'); }
    else if (type === 'destroyed') this.hud.killFeed(`${target.name} 被彻底破坏`, 'ds');
  }

  addTrauma(x) { this.trauma = Math.min(1, this.trauma + x); }

  // —— 命中与破坏 ——
  onProjectileHit(hit, dir, shot) {
    if (shot.explosive) return this._explosiveHit(hit, dir, shot);
    return this._bulletHit(hit, dir, shot);
  }

  // 人形靶 / 脱落肢体被直接命中（子弹和机炮共用）
  _bodyHit(hit, dir, shot) {
    if (hit.debris) {
      const broke = this.targets.damageLimbDebris(hit.debris, shot.damage * 0.8, hit.point);
      this.fx.bodyHit(hit.point, hit.normal, hit.debris.tag.color, false, 0.7);
      this.hud.damage(hit.point, shot.damage * 0.8, 'limb');
      this.hud.hit(broke ? 'armor' : 'body');
      this.audio.bodyHit(hit.point, false, false);
      this.hud.showTarget();
      return;
    }
    const r = this.targets.applyHit(hit, shot, dir);
    this.stats.bodyHits++;
    this.fx.bodyHit(hit.point, hit.normal, hit.part.color, !!hit.armor, shot.explosive ? 1.5 : 1);
    this.audio.bodyHit(hit.point, !!hit.armor, r.blocked);
    const kind = r.killed ? 'kill' : hit.part.cat === 'head' && !r.blocked ? 'head' : r.blocked ? 'armor' : 'body';
    this.hud.hit(kind);
    this.hud.damage(hit.point, r.dmg, (hit.part.cat === 'head' ? 'head' : '') + (r.blocked ? ' blocked' : '') + (r.armor && !r.blocked ? ' pen' : ''));
    this.audio.hitmarker();
    if (kind === 'head' || kind === 'kill') this.audio.confirm(kind);
    this.hud.showTarget();
  }

  _bulletHit(hit, dir, shot) {
    this.stats.bulletHits++;
    const n = hit.normal;
    const p = hit.point.clone().addScaledVector(dir, -0.03);
    if (hit.target || hit.debris) { this._bodyHit(hit, dir, shot); return; }
    // 常规枪弹着点：小规模火光（< HC-30 一半）+ 明显的材质碎屑、弹坑与墙体局部破坏
    this.fx.explosionVisual(p, n, shot.impactFx);
    this.fx.materialBurst(hit.mat, p, n, 0.45 + shot.impactFx * 0.75);
    this.fx.decal(p, n, 0.14 + shot.craterRadius * 0.24);
    this.fx.debris.impulse(p, 0.7 + shot.impactFx * 1.4, 2.2 + shot.impactFx * 4.5);
    if (hit.terrain) {
      const c = this.world.terrain.carve(p, shot.craterRadius);
      if (c.removed > 0) {
        this.stats.craters++;
        this.fx.chunks(c.mat, p, p.clone().addScaledVector(dir, 0.35), Math.min(6, 2 + Math.floor(c.removed / 4)), 0.65, 'medium');
      }
    } else if (hit.col && hit.col.kind === 'brick') {
      const destroyed = this.world.damageBrick(hit.col, shot.brickDamage, p, shot.brickSplash);
      if (destroyed) {
        const detached = this.world.updateConnectivity();
        if (detached.length) this.onBricksDetached(detached, p);
        this.hud.hit('body');
      }
    }
    this.audio.material(hit.mat, p, 0.45 + shot.impactFx * 0.35);
  }

  _explosiveHit(hit, dir, shot) {
    const E = CFG.explosion, T = CFG.targets;
    const p = hit.point.clone().addScaledVector(dir, -0.06);
    const n = hit.normal;
    const nv = new THREE.Vector3(n[0], n[1], n[2]);
    this.stats.explosions++;
    this.fx.explosionVisual(p, n, shot.impactFx);
    const onBody = !!(hit.target || hit.debris);
    if (onBody) this._bodyHit(hit, dir, shot); // 直接命中：先按子弹结算一次（穿甲/插板），再算爆炸溅射
    const isBrick = hit.col && hit.col.kind === 'brick';
    // 先推动已有碎片，再生成本次爆炸的新碎片（避免新碎片被重复加速）
    this.fx.debris.impulse(p, E.radius * 1.6, E.impulse);
    const res = this.world.applyExplosion(p, hit.col);
    // 人形靶的爆炸伤害：生命 / 结构 / 每块插板分别结算
    const tr = this.targets.applyExplosion(p, T.explosionRadius);
    this.targets.explodeLimbDebris(p, T.explosionRadius * 0.8);
    if (tr.length && !onBody) {
      for (const r of tr) this.hud.damage(r.target.center.clone().setY(r.target.pos.y + 1.6), r.dmg, 'splash');
      this.hud.hit(tr.some((r) => r.killed) ? 'kill' : 'body');
      this.hud.showTarget();
    }
    // 地形挖坑：任何贴近地面的爆炸都会挖（打墙根也会把地基炸出坑）
    const crater = this.world.terrain.carve(p, shot.craterRadius ?? CFG.terrain.craterRadius);
    if (crater.removed > 0) {
      this.stats.craters++;
      this.fx.materialBurst(crater.mat, p, n, 1.6);
      const back = p.clone().addScaledVector(nv, -0.8);
      this.fx.chunks(crater.mat, p, back, Math.min(14, 4 + Math.floor(crater.removed / 5)), 1.1, 'medium');
    }
    if (!hit.terrain && !onBody) this.fx.materialBurst(hit.mat, p, n, 1);
    // 结构支撑重算：被打断或地基被挖空的部分整体坍塌
    const detached = this.world.updateConnectivity();
    if (detached.length) this.onBricksDetached(detached, p);
    this.audio.explosion(p);
    if (!onBody) this.audio.material(hit.mat, p);

    const eye = this.player.eye;
    const d = eye.distanceTo(p);
    const k = Math.max(0, 1 - d / E.shakeRadius);
    this.addTrauma(E.maxShake * k * k);
    const kr = E.radius * 1.5;
    if (E.playerKnockback > 0 && d < kr) this.player.knockback(p, E.playerKnockback * (1 - d / kr));

    if (isBrick) {
      this.hud.hit(res.destroyed > 0 ? 'kill' : 'body');
      this.audio.hitmarker();
    }
  }

  onReloadEvent(name, data) {
    this.audio.reloadSfx(name);
    if (name === 'magDrop' && data) {
      // 旧弹匣掉到世界里（枪模空间 ≈ 相机空间）
      this.camera.updateMatrixWorld();
      const pos = this.camera.localToWorld(data.pos.clone());
      const vel = this.player.vel.clone().multiplyScalar(0.8).add(new THREE.Vector3(rand(-0.3, 0.3), -1, rand(-0.3, 0.3)));
      // 兼容数组 [w, h, d] 与 Vector3，避免调用 Array.clone() 抛异常导致渲染循环中断
      const sz = Array.isArray(data.size)
        ? new THREE.Vector3(data.size[0], data.size[1], data.size[2])
        : (data.size?.clone ? data.size.clone() : new THREE.Vector3(0.075, 0.26, 0.12));
      this.fx.debris.spawn({
        pos, vel, size: sz, color: data.color ?? 0x4a525c, bounce: 0.25, friction: 0.7,
        tier: 'large', life: CFG.debris.largeLife, spin: 6,
      });
      this.stats.magsDropped++;
      this.audio.reloadSfx('magLand', 0.45);
    }
  }

  onBrickDestroyed(b, point) {
    this.stats.bricksDestroyed++;
    const M = MATERIALS[b.struct.mat];
    this.fx.chunks(b.struct.mat, b.center, point, M.debris.count, 1, 'medium', b.size);
    const n = b.center.clone().sub(point).normalize();
    this.fx.materialBurst(b.struct.mat, b.center, [n.x, n.y, n.z], 0.5);
  }

  onBricksDetached(list, point) {
    this.stats.bricksDetached += list.length;
    const c = new THREE.Vector3();
    for (const b of list) {
      c.add(b.center);
      const dir = b.center.clone().sub(point).setY(0).normalize();
      this.fx.debris.spawn({
        pos: b.center.clone(),
        vel: dir.multiplyScalar(rand(0.5, 2)).add(new THREE.Vector3(rand(-0.4, 0.4), rand(0, 0.8), rand(-0.4, 0.4))),
        size: new THREE.Vector3(b.size[0] * 0.97, b.size[1] * 0.97, b.size[2] * 0.97),
        color: b.color.getHex(), bounce: 0.1, friction: 0.85, tier: 'large',
        life: CFG.debris.largeLife * rand(0.9, 1.1), spin: 1.5, quat: new THREE.Quaternion(),
      });
    }
    c.divideScalar(list.length);
    this.audio.crumble(c, list.length);
  }

  // —— 主循环 ——
  frame() {
    const rawDt = this.clock.getDelta();
    const dt = Math.min(0.05, Math.max(0, rawDt));
    try {
      if (this.gunsmith.open) {
        this.gunsmith.update(dt);
        this.renderInspect();
        return;
      }
      if (this.running && dt > 0) this.update(dt);
      this.render();
    } catch (e) {
      // 防止单帧异常让 Three.js 的 WebGLAnimation 永久停止
      console.error('主循环帧异常:', e);
    } finally {
      this.input.endFrame();
    }
  }

  step(n = 1, dt = 1 / 60) { // 测试用：同步推进模拟
    for (let i = 0; i < n; i++) { this.update(dt); this.input.endFrame(); }
    this.render();
  }

  update(dt) {
    this.time += dt;
    this.stats.frames++;
    const pl = this.player;
    pl.update(dt, this.input);
    this.weapon.update(dt, this.input, pl);

    for (const e of pl.events) {
      if (e === 'footstep') this.audio.footstep(pl.sprinting);
      else if (e === 'jump' || e === 'mantle') this.audio.jump();
      else if (e === 'land') { this.audio.land(pl.landDip); this.addTrauma(pl.landDip * 0.25); }
      else if (e === 'dashStart') {
        this.fovPunch = CFG.dash.fovPunch;
        this.dashFx = 1;
        this.audio.dash();
      } else if (e === 'dashEnd') {
        this.audio.dashEnd();
        this.addTrauma(0.12);
        pl.landDip = Math.max(pl.landDip, 0.35);
        if (pl.grounded) {
          const c = new THREE.Color(0x9a8f7c);
          for (let i = 0; i < 10; i++) {
            this.fx.norm.emit({
              x: pl.pos.x + rand(-0.3, 0.3), y: 0.1, z: pl.pos.z + rand(-0.3, 0.3),
              vx: rand(-1.5, 1.5) - pl.dash.dir.x, vy: rand(0.2, 1), vz: rand(-1.5, 1.5) - pl.dash.dir.z,
              c0: c, life: rand(0.5, 0.9), s0: 0.3, s1: 0.9, a: 0.35, drag: 3, fadeIn: 0.1,
            });
          }
        }
      }
    }

    this.targets.update(dt);
    this.targets.pushOut(pl.pos, CFG.player.radius ?? 0.4);
    this.projectiles.update(dt);
    this.world.terrain.flush(); // 重建本帧被挖动的地形分块
    this.fx.update(dt);
    this._updateCamera(dt);

    const wp = this.weapon, W = wp.st;
    // 倍镜：开镜到位后隐藏枪模，显示镜内遮罩
    this.scoped = W.adsFov < 45 && this.viewmodel.adsW > 0.85 && pl.ads && !wp.reloading;
    this.viewmodel.camera.fov = 60 - this.viewmodel.adsW * 14;
    this.viewmodel.camera.updateProjectionMatrix();
    this.viewmodel.update(dt, {
      speed: pl.horizSpeed(), grounded: pl.grounded, sprint: pl.sprinting && pl.moving, ads: pl.ads,
      reloadF: wp.reloading ? wp.reloadT / wp.reloadDur : -1,
      reloadEmpty: wp.reloadEmpty, ammo: wp.ammo, adsTime: W.adsTime, lower: wp.lower, hide: this.scoped,
      dash: pl.dash.active, mouseDX: this.input.mouseDX, mouseDY: this.input.mouseDY,
      bobPhase: pl.bobPhase, firing: pl.firing, landDip: pl.landDip,
    });

    this.camera.getWorldDirection(this._fwd);
    // 地下判定：头顶上方是实心地形
    const T = this.world.terrain, cp = this.camera.position;
    const under = T.sample(cp.x, cp.y + 1.2, cp.z) > 0 || T.sample(cp.x, cp.y + 2.5, cp.z) > 0;
    this.underground += ((under ? 1 : 0) - this.underground) * Math.min(1, dt * 3);
    this.caveFill.position.copy(cp);
    this.caveFill.intensity = 6 * this.underground;
    const fl = this.flashlightOn || this.underground > 0.5;
    this.flashlight.intensity += ((fl ? 60 : 0) - this.flashlight.intensity) * Math.min(1, dt * 12);
    this.flashlight.position.copy(cp).addScaledVector(this._fwd, 0.2);
    this.flashlight.target.position.copy(cp).addScaledVector(this._fwd, 10);
    this.audio.setListener(this.camera.position, this._fwd);

    const fs = this.fx.stats();
    this.hud.update(dt, {
      fov: this.camera.fov, spread: this.weapon.spread, ads: pl.ads, sprint: pl.sprinting && pl.moving,
      firing: pl.firing, ammo: wp.ammo, mag: W.magazineSize, infinite: W.infiniteAmmo,
      reloading: wp.reloading, reloadP: wp.reloadT / wp.reloadDur, reloadEmpty: wp.reloadEmpty,
      weaponId: wp.id, mode: wp.cur.mode, suppressed: W.suppressed, slots: wp.slots, slotIdx: wp.slotIdx,
      lower: wp.lower, scoped: this.scoped,
      dashCd: pl.dash.cd, dashMax: CFG.dash.cooldown, dashFx: this.dashFx,
      grounded: pl.grounded, speed: pl.horizSpeed(), imeWarn: this.input.imeWarn,
      debris: fs.debris, particles: fs.particles, projectiles: this.projectiles.active.length,
    }, this.camera, this.targets.lastHit);
  }

  _updateCamera(dt) {
    const C = CFG.camera, pl = this.player;
    // FOV：开镜 / 冲刺 / 位移冲击
    const targetFov = pl.ads && !this.weapon.reloading ? this.weapon.st.adsFov : C.fov + (pl.sprinting && pl.moving ? C.sprintFovAdd : 0);
    this.fovPunch = Math.max(0, this.fovPunch - dt * CFG.dash.fovPunch * 5);
    this.dashFx = pl.dash.active ? 1 : Math.max(0, this.dashFx - dt * 5);
    if (this.baseFov === undefined) this.baseFov = C.fov;
    this.baseFov += (targetFov - this.baseFov) * Math.min(1, C.fovLerp * dt);
    this.camera.fov = this.baseFov + this.fovPunch;
    this.camera.updateProjectionMatrix();
    const H = this.renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    this.fx.setScale(H / (2 * Math.tan(this.camera.fov * DEG / 2)));

    // 头部晃动
    const hs = pl.horizSpeed();
    const bob = pl.grounded && !pl.dash.active ? Math.min(1, hs / 8) * C.headBob * (pl.ads ? 0.3 : 1) : 0;
    const by = -Math.abs(Math.sin(pl.bobPhase)) * bob;
    const bx = Math.cos(pl.bobPhase) * bob * 0.5;

    // 震屏（trauma²，平滑噪声）
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const sh = this.trauma * this.trauma;
    const t = this.time * 32;
    const nz = (a, b) => Math.sin(t * a + b) * 0.6 + Math.sin(t * a * 2.31 + b * 1.7) * 0.4;
    const sp = sh * 2.4 * DEG * nz(1.0, 0.3);
    const sy = sh * 2.4 * DEG * nz(0.83, 1.9);
    const sr = sh * 1.8 * DEG * nz(0.67, 4.1);

    const right = new THREE.Vector3(Math.cos(pl.yaw), 0, -Math.sin(pl.yaw));
    const eye = pl.eye;
    this.camera.position.set(eye.x, eye.y + by - pl.landDip * 0.12, eye.z).addScaledVector(right, bx);
    const roll = pl.dash.active || this.dashFx > 0 ? -(pl.dash.side || 0) * CFG.dash.rollDeg * DEG * this.dashFx : 0;
    this.camera.rotation.set(pl.pitch + pl.recoilPitch + sp, pl.yaw + pl.recoilYaw + sy, roll + sr);
  }

  render() {
    const r = this.renderer;
    r.clear();
    r.render(this.scene, this.camera);
    r.clearDepth();
    r.render(this.viewmodel.scene, this.viewmodel.camera);
  }

  // 改装界面：只渲染枪模（深色背景）
  renderInspect() {
    const r = this.renderer;
    r.setClearColor(0x14181e, 1);
    r.clear();
    r.render(this.viewmodel.scene, this.viewmodel.camera);
    r.setClearColor(0x000000, 0);
  }

  // 测试/调试用状态快照
  snapshot() {
    const pl = this.player;
    return {
      running: this.running,
      pos: pl.pos.toArray().map((v) => +v.toFixed(3)),
      vel: pl.vel.toArray().map((v) => +v.toFixed(3)),
      speed: +pl.horizSpeed().toFixed(3), grounded: pl.grounded, sprinting: pl.sprinting,
      dash: { active: pl.dash.active, cd: +pl.dash.cd.toFixed(3), lastDistance: +pl.dash.lastDistance.toFixed(3), count: pl.dash.count },
      weapon: this.weapon.id, slots: this.weapon.slots.slice(), mode: this.weapon.cur.mode, ammo: this.weapon.ammo, reloading: this.weapon.reloading, shots: this.weapon.shots,
      projectiles: this.projectiles.active.length, fired: this.projectiles.fired,
      recoilPitchDeg: +((pl.recoilPitch) / DEG).toFixed(3), pitchDeg: +(pl.pitch / DEG).toFixed(3),
      bricksAlive: this.world.aliveBrickCount(), ...this.stats, ...this.fx.stats(), ...this.world.terrain.stats(), ...this.targets.stats(), fps: this.hud.lastFps,
    };
  }
}

try {
  window.GAME = new Game();
  if (new URLSearchParams(location.search).has('autostart')) window.GAME.start();
} catch (e) {
  console.error(e);
  const el = document.getElementById('fatal');
  el.style.display = 'block';
  el.textContent = '启动失败：' + e.message + '\n（请确认浏览器支持 WebGL，并通过 start.bat 启动）';
}
