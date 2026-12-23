// Keyboard state for the player: held keys are read every frame, while
// one-shot actions (item use, restart, camera, pause, mute) are consumed once
// so a single key press never fires twice.

const KEY_LEFT = ['KeyA', 'ArrowLeft'];
const KEY_RIGHT = ['KeyD', 'ArrowRight'];
const KEY_UP = ['KeyW', 'ArrowUp'];
const KEY_DOWN = ['KeyS', 'ArrowDown'];
const KEY_DRIFT = ['Space', 'ShiftLeft'];
const KEY_ITEM = ['KeyE'];

export class Input {
  constructor() {
    this.down = new Set();
    this.pressed = new Set();
    this.enabled = true;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.down.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.down.clear();
    });
  }

  anyDown(codes) {
    for (const c of codes) if (this.down.has(c)) return true;
    return false;
  }

  anyPressed(codes) {
    for (const c of codes) if (this.pressed.has(c)) return true;
    return false;
  }

  get throttle() {
    return this.enabled && this.anyDown(KEY_UP) ? 1 : 0;
  }

  get brake() {
    return this.enabled && this.anyDown(KEY_DOWN) ? 1 : 0;
  }

  get steer() {
    if (!this.enabled) return 0;
    let s = 0;
    if (this.anyDown(KEY_LEFT)) s -= 1;
    if (this.anyDown(KEY_RIGHT)) s += 1;
    return s;
  }

  get drift() {
    return this.enabled && this.anyDown(KEY_DRIFT);
  }

  writeControls(controls) {
    controls.throttle = this.throttle;
    controls.brake = this.brake;
    controls.steer = this.steer;
    controls.drift = this.drift;
    controls.useItem = this.anyPressed(KEY_ITEM);
  }

  consume(codeList) {
    const hit = this.anyPressed(codeList);
    if (hit) for (const c of codeList) this.pressed.delete(c);
    return hit;
  }

  consumeStart() {
    return this.consume(['Enter', 'NumpadEnter']);
  }

  consumeRestart() {
    return this.consume(['KeyR']);
  }

  consumeCamera() {
    return this.consume(['KeyC']);
  }

  consumePause() {
    return this.consume(['KeyP', 'Escape']);
  }

  consumeMute() {
    return this.consume(['KeyM']);
  }

  endFrame() {
    this.pressed.clear();
  }
}
