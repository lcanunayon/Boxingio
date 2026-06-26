export class InputHandler {
  constructor(canvas) {
    this.canvas = canvas;
    this.locked = false;

    // Mouse delta accumulated per frame
    this.mouseDX = 0;
    this.mouseDY = 0;

    // Buttons held this frame
    this.keys = {};
    this.mouseButtons = {};

    // One-shot punch triggers (consumed after read)
    this._punchQueue = [];

    this._bindEvents();
  }

  _bindEvents() {
    // Pointer lock
    this.canvas.addEventListener('click', () => {
      if (!this.locked) this.canvas.requestPointerLock();
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });

    document.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      this.mouseButtons[e.button] = true;
      // LMB = left hook, RMB = right hook
      if (e.button === 0) this._punchQueue.push('leftHook');
      if (e.button === 2) this._punchQueue.push('rightHook');
    });

    document.addEventListener('mouseup', (e) => {
      this.mouseButtons[e.button] = false;
    });

    document.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('keydown', (e) => {
      if (this.keys[e.code]) return; // already held
      this.keys[e.code] = true;
      if (e.code === 'KeyQ') this._punchQueue.push('leftJab');
      if (e.code === 'KeyE') this._punchQueue.push('rightCross');
    });

    document.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });
  }

  // Called once per frame — returns and clears accumulated mouse delta
  consumeMouseDelta() {
    const dx = this.mouseDX;
    const dy = this.mouseDY;
    this.mouseDX = 0;
    this.mouseDY = 0;
    return { dx, dy };
  }

  // Returns all punch actions queued since last call and clears them
  consumePunches() {
    const punches = this._punchQueue.slice();
    this._punchQueue.length = 0;
    return punches;
  }

  isHeld(code) { return !!this.keys[code]; }

  get highGuard() { return this.isHeld('ShiftLeft') || this.isHeld('ShiftRight'); }
  get lowGuard()  { return this.isHeld('ControlLeft') || this.isHeld('ControlRight'); }
  get movingLeft()  { return this.isHeld('KeyA'); }
  get movingRight() { return this.isHeld('KeyD'); }
  get movingForward() { return this.isHeld('KeyW'); }
  get movingBack()    { return this.isHeld('KeyS'); }
}
