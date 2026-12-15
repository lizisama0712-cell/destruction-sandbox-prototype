// 游戏内调参面板（按 T 开关）。根据 CFG 自动生成，修改即时生效。
import { CFG, DEFAULT_CONFIG, saveConfig, resetConfig } from './config.js';

const SECTION_NAMES = {
  player: '人物移动', camera: '镜头', dash: '短距离位移', weapon: 'HC-30 重型机炮', guns: '其他枪械（步枪 / 冲锋枪 / 手枪）', targets: '人形靶 / 插板 / 身体破坏', terrain: '地形',
  explosion: '爆炸', debris: '碎片 / 性能', graphics: '画面', audio: '声音', materials: '材料耐久',
};

function stepFor(v) {
  const a = Math.abs(v);
  if (a === 0) return 0.01;
  if (a < 0.01) return 0.0001;
  if (a < 1) return 0.01;
  if (a < 10) return 0.05;
  if (a < 100) return 0.5;
  return 5;
}

export class TuningPanel {
  constructor(onChange) {
    this.el = document.getElementById('tuning');
    this.body = document.getElementById('tuning-body');
    this.onChange = onChange;
    this.open = false;
    this.onClose = null;
    document.getElementById('tuning-close').onclick = () => { this.toggle(false); this.onClose?.(); };
    document.getElementById('tuning-save').onclick = () => { saveConfig(); this._flash('已保存到浏览器'); };
    document.getElementById('tuning-reset').onclick = () => { resetConfig(); this.build(); this.onChange(); this._flash('已恢复默认'); };
    document.getElementById('tuning-copy').onclick = async () => {
      const txt = JSON.stringify(CFG, null, 2);
      try { await navigator.clipboard.writeText(txt); this._flash('JSON 已复制'); }
      catch { console.log(txt); this._flash('复制失败，已输出到控制台'); }
    };
    this.build();
  }

  _flash(msg) {
    const m = document.getElementById('tuning-msg');
    m.textContent = msg;
    clearTimeout(this._t);
    this._t = setTimeout(() => { m.textContent = ''; }, 1800);
  }

  build() {
    this.body.innerHTML = '';
    const addRows = (obj, def, container, prefix) => {
      for (const k of Object.keys(obj)) {
        const v = obj[k];
        if (typeof v === 'object') {
          const sub = document.createElement('div');
          sub.className = 'tsub';
          sub.textContent = k;
          container.appendChild(sub);
          addRows(v, def[k], container, prefix + k + '.');
          continue;
        }
        const row = document.createElement('label');
        row.className = 'trow';
        const name = document.createElement('span');
        name.textContent = k;
        name.title = prefix + k;
        row.appendChild(name);
        const input = document.createElement('input');
        if (typeof v === 'boolean') {
          input.type = 'checkbox';
          input.checked = v;
          input.onchange = () => { obj[k] = input.checked; this.onChange(prefix + k); };
        } else {
          input.type = 'number';
          input.step = stepFor(def?.[k] ?? v);
          input.value = v;
          input.oninput = () => {
            const n = parseFloat(input.value);
            if (!Number.isNaN(n)) { obj[k] = n; this.onChange(prefix + k); }
          };
        }
        input.addEventListener('keydown', (e) => e.stopPropagation());
        row.appendChild(input);
        container.appendChild(row);
      }
    };
    for (const sec of Object.keys(CFG)) {
      const box = document.createElement('details');
      if (['player', 'dash', 'weapon'].includes(sec)) box.open = true;
      const sum = document.createElement('summary');
      sum.textContent = SECTION_NAMES[sec] || sec;
      box.appendChild(sum);
      addRows(CFG[sec], DEFAULT_CONFIG[sec], box, sec + '.');
      this.body.appendChild(box);
    }
  }

  toggle(force) {
    this.open = force ?? !this.open;
    this.el.style.display = this.open ? 'flex' : 'none';
  }
}
