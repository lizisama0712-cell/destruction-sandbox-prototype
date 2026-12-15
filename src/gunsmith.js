// 改装界面（按 B）：选武器 → 放入槽位 1~4 → 选择配件 → 看模型与属性变化。
// 左侧显示枪的侧面模型（第一人称枪模的展示姿势），并在模型上标出可安装位置。
import { GUNS, WEAPON_ORDER } from './guns.js';
import { ATTACHMENTS, SLOT_NAMES, computeStats } from './attachments.js';
import { SLOT_COUNT } from './weapon.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 属性对照：原始（无配件）= 100 的相对值；lower = 数值越低越好
function statRows(id, att) {
  const b = computeStats(id, {}), a = computeStats(id, att);
  const rel = (x, y) => Math.round(100 * x / y);
  const mag = (st) => Math.tan(85 * Math.PI / 360) / Math.tan(st.adsFov * Math.PI / 360);
  return [
    { name: '伤害（单发）', b: Math.round(b.damage), a: Math.round(a.damage), info: true },
    { name: '穿甲等级', b: b.penetration, a: a.penetration, info: true },
    { name: '射速（发/分）', b: Math.round(b.fireRate * 60), a: Math.round(a.fireRate * 60), info: true },
    { name: '后坐力', b: 100, a: rel(a.recoilPitch + 0.6 * a.recoilYaw, b.recoilPitch + 0.6 * b.recoilYaw), lower: true },
    { name: '　垂直上跳', b: 100, a: rel(a.recoilPitch, b.recoilPitch), lower: true },
    { name: '　水平晃动', b: 100, a: rel(a.recoilYaw, b.recoilYaw), lower: true },
    { name: '射击噪声', b: 100, a: Math.round(100 * a.loudness / b.loudness) - (a.suppressed ? 0 : 0), lower: true },
    { name: '操控速度（开镜）', b: 100, a: rel(b.adsTime, a.adsTime) },
    { name: '精度（开镜）', b: 100, a: rel(b.adsSpreadMul, a.adsSpreadMul) },
    { name: '换弹速度', b: 100, a: rel(b.reloadTime, a.reloadTime) },
    { name: '移动速度', b: 100, a: rel(a.moveMul, b.moveMul) },
    { name: '弹匣容量', b: b.magazineSize, a: a.magazineSize },
    { name: '开镜倍率', b: mag(b).toFixed(1) + 'x', a: mag(a).toFixed(1) + 'x', text: true },
  ];
}

export class Gunsmith {
  constructor(game) {
    this.game = game;
    this.el = $('gunsmith');
    this.open = false;
    this.viewId = 'ar';
    this.hoverSlot = null;
    this.markers = $('gs-markers');
    this.onClose = null;
    $('gs-close').onclick = () => { this.toggle(false); this.onClose?.(); };
    this.el.addEventListener('mousedown', (e) => e.stopPropagation());
  }

  toggle(force) {
    this.open = force ?? !this.open;
    this.el.style.display = this.open ? 'flex' : 'none';
    this.markers.style.display = this.open ? 'block' : 'none';
    document.body.classList.toggle('gs-open', this.open);
    if (this.open) {
      this.viewId = this.game.weapon.id;
      this._show();
    } else {
      this.game.onWeaponChanged(); // 枪模换回当前手里的武器
    }
  }

  _show() {
    const W = this.game.weapon;
    this.game.viewmodel.setRig(this.viewId, W.guns[this.viewId].att);
    this.render();
  }

  render() {
    const W = this.game.weapon;
    const id = this.viewId, def = GUNS[id], att = W.guns[id].att;
    // 武器列表
    $('gs-weapons').innerHTML = WEAPON_ORDER.map((wid) => {
      const slot = W.slots.indexOf(wid);
      return `<button class="gs-w ${wid === id ? 'sel' : ''}" data-w="${wid}">
        <b>${esc(GUNS[wid].name)}</b><span>${esc(GUNS[wid].cls)}</span>${slot >= 0 ? `<i>槽位 ${slot + 1}</i>` : ''}</button>`;
    }).join('');
    for (const b of $('gs-weapons').querySelectorAll('.gs-w')) b.onclick = () => { this.viewId = b.dataset.w; this._show(); };
    // 放入槽位
    let html = '<div class="gs-row"><span class="gs-sn">放入槽位</span><div class="gs-opts">';
    for (let i = 0; i < SLOT_COUNT; i++) {
      const cur = W.slots[i];
      html += `<button class="gs-o ${cur === id ? 'sel' : ''}" data-slot="${i}" title="当前：${esc(GUNS[cur].name)}">${i + 1}<small>${esc(GUNS[cur].name.split(' ')[0])}</small></button>`;
    }
    html += '</div></div>';
    // 配件
    const slots = Object.entries(def.slots);
    if (!slots.length) html += '<div class="gs-note">HC-30 是全游戏威力最大的武器（科幻机炮），不能安装配件。</div>';
    for (const [slot, list] of slots) {
      html += `<div class="gs-row" data-row="${slot}"><span class="gs-sn">${SLOT_NAMES[slot]}</span><div class="gs-opts">`;
      html += `<button class="gs-o ${!att[slot] ? 'sel' : ''}" data-s="${slot}" data-a="">无</button>`;
      for (const aid of list) html += `<button class="gs-o ${att[slot] === aid ? 'sel' : ''}" data-s="${slot}" data-a="${aid}" title="${esc(ATTACHMENTS[aid].desc)}">${esc(ATTACHMENTS[aid].name)}</button>`;
      html += '</div></div>';
      if (att[slot]) html += `<div class="gs-desc">${esc(ATTACHMENTS[att[slot]].desc)}</div>`;
    }
    $('gs-slots').innerHTML = html;
    for (const b of $('gs-slots').querySelectorAll('[data-slot]')) b.onclick = () => { W.setSlotWeapon(+b.dataset.slot, id); this._show(); };
    for (const b of $('gs-slots').querySelectorAll('[data-s]')) {
      b.onclick = () => { W.setAttachment(id, b.dataset.s, b.dataset.a || null); this._show(); };
    }
    for (const r of $('gs-slots').querySelectorAll('[data-row]')) {
      r.onmouseenter = () => { this.hoverSlot = r.dataset.row; };
      r.onmouseleave = () => { this.hoverSlot = null; };
    }
    // 属性
    const rows = statRows(id, att);
    $('gs-stats').innerHTML = '<tr><th>属性</th><th>原始</th><th>安装后</th></tr>' + rows.map((r) => {
      let cls = '';
      if (!r.info && !r.text && r.a !== r.b) cls = ((r.a < r.b) === !!r.lower) ? 'up' : 'down';
      if (r.text && r.a !== r.b) cls = 'up';
      return `<tr class="${r.info ? 'info' : ''}"><td>${r.name}</td><td>${r.b}</td><td class="${cls}">${r.a}</td></tr>`;
    }).join('');
    $('gs-title').textContent = `${def.name} · ${def.cls}`;
  }

  // 每帧：摆放展示模型 + 更新模型上的安装位置标记
  update(dt) {
    const vm = this.game.viewmodel;
    const W = Math.max(1, innerWidth), H = Math.max(1, innerHeight);
    // 根据左右面板的实际占位动态计算无遮挡 3D 展示区域（兼容宽屏与 < 900px 小窗口）
    const leftEl = this.el.querySelector('.gs-left');
    const rightEl = this.el.querySelector('.gs-right');
    let x0 = 20, x1 = W - 20, y0 = 60, y1 = H - 20;
    if (W < 760) {
      // 窄窗口：上半区专门展示 3D 枪模，下半区放面板
      const topPanelY = Math.min(
        leftEl ? leftEl.getBoundingClientRect().top : H * 0.45,
        rightEl ? rightEl.getBoundingClientRect().top : H * 0.45,
      );
      y1 = Math.max(y0 + 120, topPanelY - 12);
    } else {
      const lRect = leftEl ? leftEl.getBoundingClientRect() : null;
      const rRect = rightEl ? rightEl.getBoundingClientRect() : null;
      x0 = (lRect ? lRect.right : 250) + 16;
      x1 = (rRect ? rRect.left : W - 420) - 16;
      if (x1 - x0 < 140) { x0 = W * 0.24; x1 = W * 0.62; }
    }
    const availW = Math.max(120, x1 - x0);
    const availH = Math.max(120, y1 - y0);
    const cx = ((x0 + x1) / W) - 1;
    const cy = 1 - ((y0 + y1) / H);
    vm.updateInspect(dt, W / H, {
      fov: 40,
      frac: (availW * 0.74) / W,
      fracH: (availH * 0.7) / H,
      cx,
      cy,
    });
    const def = GUNS[this.viewId], att = this.game.weapon.guns[this.viewId].att;
    const anchors = vm.slotAnchors();
    let html = '';
    for (const slot of Object.keys(def.slots)) {
      const p = anchors[slot];
      if (!p) continue;
      const v = p.clone().project(vm.camera);
      const x = Math.max(x0 + 8, Math.min(x1 - 14, (v.x * 0.5 + 0.5) * W));
      const y = Math.max(y0, Math.min(y1 - 18, (-v.y * 0.5 + 0.5) * H));
      const flip = x > x1 - 95;
      const name = att[slot] ? ATTACHMENTS[att[slot]].name : '空';
      html += `<div class="gs-mk ${att[slot] ? 'on' : ''} ${this.hoverSlot === slot ? 'hl' : ''} ${flip ? 'flip' : ''}" style="left:${x.toFixed(0)}px;top:${y.toFixed(0)}px"><i></i><span>${SLOT_NAMES[slot]} · ${esc(name)}</span></div>`;
    }
    if (html !== this._lastMk) { this.markers.innerHTML = html; this._lastMk = html; }
  }
}

