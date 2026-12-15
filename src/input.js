const GAME_KEYS = new Set([
  'Space', 'Tab', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyR', 'KeyF', 'KeyV', 'KeyB', 'KeyT',
  'Digit0', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'ShiftLeft', 'ShiftRight',
]);

// 键鼠输入。支持指针锁定，也提供 hold/tap 接口给自动化测试使用。
export class Input {
  constructor(dom) {
    this.dom = dom;
    this.keys = new Set();
    this.pressed = new Set();
    this.buttons = new Set();
    this.buttonsPressed = new Set();
    this.forcedKeys = new Set();
    this.forcedButtons = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.locked = false;
    this.freeLook = false; // 不支持指针锁定时的退化模式
    this.imeWarn = false;  // 检测到中文输入法干扰时提示切换英文

    const isEditable = (el) => el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);

    addEventListener('keydown', (e) => {
      if ((this.locked || this.freeLook) && !isEditable(document.activeElement)) {
        if (GAME_KEYS.has(e.code)) e.preventDefault();
        if (e.isComposing || e.key === 'Process' || e.keyCode === 229) this.imeWarn = true;
      }
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
    });
    addEventListener('keyup', (e) => {
      // 防止按钮获得焦点时松开空格触发 click，导致游戏异常切出或重锁
      if ((this.locked || this.freeLook) && !isEditable(document.activeElement) && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
      }
      this.keys.delete(e.code);
    });
    addEventListener('compositionstart', () => {
      if (this.locked || this.freeLook) this.imeWarn = true;
    });
    addEventListener('mousedown', (e) => {
      if (!this.locked && !this.freeLook) return;
      this.buttons.add(e.button);
      this.buttonsPressed.add(e.button);
    });
    addEventListener('mouseup', (e) => { this.buttons.delete(e.button); });
    addEventListener('mousemove', (e) => {
      if (!this.locked && !this.freeLook) return;
      // Chrome 在指针锁定下偶尔会给出异常的巨大位移，过滤掉
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    addEventListener('wheel', (e) => { if (this.locked || this.freeLook) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('blur', () => { this.keys.clear(); this.buttons.clear(); });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.dom;
      if (this.locked) {
        if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
      } else {
        this.keys.clear();
        this.buttons.clear();
      }
    });
  }

  requestLock() {
    // 锁定前移除按钮焦点，防止按空格/回车误触按钮
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur?.();
    // 优先使用原始鼠标输入（无系统加速）；不支持时退回普通锁定；仍失败会触发 pointerlockerror
    try {
      const p = this.dom.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) p.catch(() => {
        try { const q = this.dom.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch (e) { /* 由 pointerlockerror 处理 */ }
      });
    } catch (e) { /* 由 pointerlockerror 处理 */ }
  }

  down(code) { return this.keys.has(code) || this.forcedKeys.has(code); }
  justPressed(code) { return this.pressed.has(code); }
  btn(b) { return this.buttons.has(b) || this.forcedButtons.has(b); }
  btnPressed(b) { return this.buttonsPressed.has(b); }

  // —— 自动化测试接口 ——
  hold(code, on = true) { on ? this.forcedKeys.add(code) : this.forcedKeys.delete(code); }
  holdButton(b, on = true) { on ? this.forcedButtons.add(b) : this.forcedButtons.delete(b); }
  tap(code) { this.pressed.add(code); }
  tapButton(b) { this.buttonsPressed.add(b); }
  look(dx, dy) { this.mouseDX += dx; this.mouseDY += dy; }

  endFrame() {
    this.pressed.clear();
    this.buttonsPressed.clear();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
  }
}
