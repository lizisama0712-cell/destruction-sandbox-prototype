// HUD：动态准星、命中标记、弹药、位移冷却、状态与性能信息。
const $ = (id) => document.getElementById(id);

export class HUD {
  constructor() {
    this.ch = $('crosshair');
    this.lines = [...this.ch.querySelectorAll('.ch')];
    this.hm = $('hitmarker');
    this.ammo = $('ammo');
    this.ammoMax = $('ammo-max');
    this.reload = $('reload');
    this.dashFill = $('dash-fill');
    this.dashLabel = $('dash-label');
    this.status = $('status');
    this.fps = $('fps');
    this.speedlines = $('speedlines');
    this.hmT = 0;
    this.pulse = 0;
    this.frames = 0;
    this.fpsT = 0;
    this.lastFps = 0;
  }

  hit(kill) {
    this.hmT = kill ? 0.35 : 0.2;
    this.hm.classList.toggle('kill', !!kill);
  }
  fireKick() { this.pulse = 1; }

  update(dt, s) {
    // 准星间距 = 扩散角对应的屏幕像素
    const focal = (innerHeight / 2) / Math.tan((s.fov * Math.PI / 180) / 2);
    const gap = Math.tan(s.spread * Math.PI / 180) * focal + 5 + this.pulse * 6;
    this.pulse = Math.max(0, this.pulse - dt * 10);
    const [t, r, b, l] = this.lines;
    t.style.transform = `translate(-50%, ${-gap - 10}px)`;
    b.style.transform = `translate(-50%, ${gap}px)`;
    l.style.transform = `translate(${-gap - 10}px, -50%)`;
    r.style.transform = `translate(${gap}px, -50%)`;
    this.ch.style.opacity = s.ads ? 0.25 : (s.sprint && !s.firing ? 0.35 : 1);

    this.hmT = Math.max(0, this.hmT - dt);
    this.hm.style.opacity = this.hmT > 0 ? Math.min(1, this.hmT * 8) : 0;

    this.ammo.textContent = s.infinite ? '∞' : s.ammo;
    this.ammo.classList.toggle('low', !s.infinite && s.ammo <= s.mag * 0.2);
    this.ammoMax.textContent = '/ ' + s.mag;
    this.reload.style.display = s.reloading ? 'block' : 'none';
    if (s.reloading) this.reload.textContent = `换弹中 ${Math.round(s.reloadP * 100)}%`;

    const ready = s.dashCd <= 0;
    this.dashFill.style.width = `${(1 - s.dashCd / s.dashMax) * 100}%`;
    this.dashFill.classList.toggle('ready', ready);
    this.dashLabel.textContent = ready ? '位移 Q  就绪' : `位移 Q  ${s.dashCd.toFixed(1)}s`;

    this.speedlines.style.opacity = s.dashFx.toFixed(3);

    this.frames++;
    this.fpsT += dt;
    if (this.fpsT >= 0.5) { this.lastFps = Math.round(this.frames / this.fpsT); this.frames = 0; this.fpsT = 0; }
    const st = [];
    st.push(s.sprint ? '冲刺' : s.ads ? '开镜' : '行走');
    if (!s.grounded) st.push('空中');
    this.status.textContent = `${st.join(' · ')}   ${s.speed.toFixed(1)} m/s`;
    this.fps.textContent = `${this.lastFps} FPS · 碎块 ${s.debris} · 粒子 ${s.particles} · 弹丸 ${s.projectiles}`;
  }
}
