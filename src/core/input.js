// Keyboard + mouse + gamepad input, polled by the game loop.
import { GamepadInput } from './gamepad.js';

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();      // keys pressed this frame (cleared each frame)
    this.mouse = { x: 0, y: 0, down: false, rightDown: false, clicked: false };
    // game.js sets `this.input.game = this` so the gamepad can reach camera/player/touch
    this.game = null;
    this.gamepad = new GamepadInput(this);

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (e.code === 'Tab') e.preventDefault();
      // Space is the dodge key: stop page scroll unless a form control owns it
      if (e.code === 'Space' && !/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName || '') && !e.target.isContentEditable) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    // A missed mouseup (window blur, pointer canceled, synthetic event streams)
    // must never leave mouse.down latched - a stuck true here locks the hero's
    // facing toward the aim cursor forever with no input held (mouse.down no
    // longer fires an attack itself - see game.js TODO 684).
    const clearAll = () => { this.keys.clear(); this.mouse.down = false; this.mouse.rightDown = false; this.gamepad.release(); };
    window.addEventListener('blur', clearAll);
    window.addEventListener('pointercancel', clearAll);
    document.addEventListener('visibilitychange', () => { if (document.hidden) clearAll(); });

    canvas.addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) { this.mouse.down = true; this.mouse.clicked = true; }
      if (e.button === 2) this.mouse.rightDown = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.down = false;
      if (e.button === 2) this.mouse.rightDown = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  isDown(code) { return this.keys.has(code); }
  wasPressed(code) { return this.pressed.has(code); }

  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
    // after the clear, so pad presses are visible to the NEXT frame's wasPressed
    this.gamepad.poll();
  }
}
