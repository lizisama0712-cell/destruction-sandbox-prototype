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

    addEventListener('keydown', (e) => {
      if (['Space', 'Tab', 'KeyQ'].includes(e.code) && this.locked) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); });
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
      if (!this.locked) { this.keys.clear(); this.buttons.clear(); }
    });
  }

  requestLock() {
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
