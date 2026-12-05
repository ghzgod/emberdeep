import { Vector3 } from 'three';

// Standard-mapping gamepad support (Xbox/PlayStation). Polled once per frame
// from Input.endFrame, so every action lands in the SAME state the keyboard,
// mouse and touch joystick write to (input.keys/pressed, mouse.*, touch.move):
// cooldowns, state guards and menus behave exactly as for a key press.
// Needs input.game (set by game.js) for camera, player and touch refs.

const B_A = 0, B_B = 1, B_X = 2, B_Y = 3, B_LB = 4, B_RB = 5, B_LT = 6, B_RT = 7;
const B_BACK = 8, B_START = 9, B_UP = 12, B_DOWN = 13, B_LEFT = 14, B_RIGHT = 15;
const DEADZONE = 0.2;
const DODGE_RE = /dodge|roll|dash|charge|blink|leap/;
// .inv-slot are plain divs with click handlers; the rest is native controls
const NAV_SEL = 'button, [role="button"], a[href], select, [tabindex]:not([tabindex="-1"]), .inv-slot';
const HUD_SEL = '#hud, #hotbar, #touch-ui, #minimap';
const BACK_RE = /^(back|cancel|close|no|done|x|×)$/i;
const BACK_ID_RE = /(^|[-_])(back|cancel|close)($|[-_])/i;

export class GamepadInput {
  constructor(input) {
    this.input = input;
    this.count = 0;
    this.used = false;                 // pad touched this session: gates menu auto-focus
    this.cur = new Uint8Array(16);     // reused every poll, no per-frame allocation
    this.prev = new Uint8Array(16);
    this.l = new Float32Array(2);      // left stick after radial deadzone
    this.r = new Float32Array(2);      // right stick after radial deadzone
    this.ownJoy = false;               // we set touch.joyActive
    this.ownDown = false;              // we set mouse.down
    this.ownRight = false;             // we set mouse.rightDown
    this.talkHeld = null;              // key code we hold for push-to-talk
    this.menuDir = -1; this.menuNext = 0;
    this.wasMenu = false; this.focusTries = 0;
    this.cands = [];
    this._v = new Vector3();
    const recount = () => {
      let n = 0;
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (let i = 0; i < pads.length; i++) if (pads[i] && pads[i].connected) n++;
      this.count = n;
      if (!n) this.release();
    };
    window.addEventListener('gamepadconnected', recount);
    window.addEventListener('gamepaddisconnected', recount);
  }

  // Drop everything we hold. Called on blur/hidden/disconnect/leaving play.
  release() {
    const inp = this.input, g = inp.game;
    if (this.ownDown) inp.mouse.down = false;
    if (this.ownRight) inp.mouse.rightDown = false;
    if (this.ownJoy && g && g.touch) { g.touch.joyActive = false; g.touch.move.x = 0; g.touch.move.z = 0; }
    if (this.talkHeld) inp.keys.delete(this.talkHeld);
    this.ownDown = this.ownRight = this.ownJoy = false;
    this.talkHeld = null;
    this.menuDir = -1;
  }

  // Radial deadzone with rescale so output ramps 0..1 from the rim of the zone.
  _stick(x, y, out) {
    const m = Math.hypot(x, y);
    if (m < DEADZONE) { out[0] = 0; out[1] = 0; return; }
    const s = Math.min(1, (m - DEADZONE) / (1 - DEADZONE)) / m;
    out[0] = x * s; out[1] = y * s;
  }

  // one-shot: pressed only, never in keys (nothing would ever release it)
  _press(code) { this.input.pressed.add(code); }
  _edge(i) { return this.cur[i] === 1 && this.prev[i] === 0; }

  poll() {
    if (!this.count) return;
    const g = this.input.game;
    const pads = navigator.getGamepads();
    let pad = null;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected && p.mapping === 'standard') { pad = p; break; }
    }
    if (!pad || !g || !g.player) return;

    const btns = pad.buttons, cur = this.cur;
    this.prev.set(cur);
    for (let i = 0; i < 16; i++) {
      const b = btns[i];
      cur[i] = b && (b.pressed || b.value > 0.5) ? 1 : 0;
    }
    const ax = pad.axes;
    this._stick(ax[0] || 0, ax[1] || 0, this.l);
    this._stick(ax[2] || 0, ax[3] || 0, this.r);
    if (!this.used) {
      let any = this.l[0] || this.l[1] || this.r[0] || this.r[1];
      for (let i = 0; i < 16 && !any; i++) any = cur[i];
      if (!any) return;
      this.used = true;
    }

    if (g.state === 'playing') {
      this.wasMenu = false;
      this._play(g);
    } else {
      if (!this.wasMenu) { this.wasMenu = true; this.focusTries = 0; this.release(); }
      this._menu(g);
    }
  }

  _play(g) {
    const inp = this.input, p = g.player, cur = this.cur, kb = g.settings.keybinds;
    const lx = this.l[0], ly = this.l[1], rx = this.r[0], ry = this.r[1];
    const moving = lx !== 0 || ly !== 0;
    const touch = g.touch;

    // Movement: ride the touch joystick's injection path (analog, overrides keys).
    // Never fight a real finger on the joystick.
    if (touch && touch._joyId === null) {
      if (moving) { touch.joyActive = true; touch.move.x = lx; touch.move.z = ly; this.ownJoy = true; }
      else if (this.ownJoy) { touch.joyActive = false; touch.move.x = 0; touch.move.z = 0; this.ownJoy = false; }
    }

    // Aim: right stick, else follow movement. Stick is screen-relative, so
    // rotate by camYaw like moveDir, then aim the mouse at that ground point:
    // game.js re-derives aimAngle from the mouse ray every frame on desktop.
    let sx = 0, sz = 0;
    if (rx !== 0 || ry !== 0) { sx = rx; sz = ry; } else if (moving) { sx = lx; sz = ly; }
    if ((sx !== 0 || sz !== 0) && !g._sceneLock) {
      const cy = Math.cos(g.camYaw), sy = Math.sin(g.camYaw);
      let wx = sx * cy + sz * sy, wz = -sx * sy + sz * cy;
      const wl = Math.hypot(wx, wz) || 1;
      wx /= wl; wz /= wl;
      p.aimAngle = Math.atan2(wz, wx); p.aimDir.x = wx; p.aimDir.z = wz;
      const v = this._v.set(p.pos.x + wx * 6, 0, p.pos.z + wz * 6).project(g.camera);
      inp.mouse.x = (v.x * 0.5 + 0.5) * window.innerWidth;
      inp.mouse.y = (-v.y * 0.5 + 0.5) * window.innerHeight;
    }

    // Triggers: RT held = basic attack through tryBasicAttack (its own cooldown),
    // LT held = secondary (rightDown).
    if (cur[B_RT]) {
      if (!inp.mouse.down) { inp.mouse.down = true; this.ownDown = true; }
      if (!g.inTown && !g._sceneLock && !p.dead) p.tryBasicAttack(g);
    } else if (this.ownDown) { inp.mouse.down = false; this.ownDown = false; }
    if (cur[B_LT]) { inp.mouse.rightDown = true; this.ownRight = true; }
    else if (this.ownRight) { inp.mouse.rightDown = false; this.ownRight = false; }

    // One-shot buttons become key presses so game.js treats them as keyboard.
    if (this._edge(B_X)) this._press('Digit1');
    if (this._edge(B_Y)) this._press('Digit2');
    if (this._edge(B_LB)) this._press('Digit3');
    if (this._edge(B_RB)) this._press('Digit4');
    if (this._edge(B_A)) this._press(kb.interact);
    if (this._edge(B_B)) {
      // dodge is a class ability, not a global action: fire the slot that holds one
      const abs = p.classDef.abilities;
      for (let s = 0; s < 4; s++) {
        const ab = abs[p.abilityOrder[s]];
        if (ab && DODGE_RE.test(ab.id)) { this._press(`Digit${s + 1}`); break; }
      }
    }
    if (this._edge(B_UP)) this._press(kb.potion);
    if (this._edge(B_LEFT)) this._press(kb.quests);
    if (this._edge(B_RIGHT)) this._press(kb.mastery);
    if (this._edge(B_BACK)) this._press('KeyI');
    if (this._edge(B_START)) this._press('Escape');
    // D-pad down = push-to-talk, level like the key
    if (cur[B_DOWN] && !this.talkHeld) { this.talkHeld = kb.talk; inp.keys.add(kb.talk); }
    else if (!cur[B_DOWN] && this.talkHeld) { inp.keys.delete(this.talkHeld); this.talkHeld = null; }
  }

  // ---- menus: spatial focus over the top overlay's visible buttons ----
  _collect() {
    const out = this.cands; out.length = 0;
    const vw = window.innerWidth, vh = window.innerHeight;
    const nodes = document.querySelectorAll(NAV_SEL);
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest(HUD_SEL)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (cx < 0 || cy < 0 || cx >= vw || cy >= vh) continue;
      // occluded or clipped controls (behind a modal, scrolled out) fail the hit test
      const hit = document.elementFromPoint(cx, cy);
      if (hit && el.contains(hit)) out.push(el);
    }
    return out;
  }

  _root(el) { return el.closest('.overlay, [role="dialog"], dialog, #item-actions') || document.body; }

  // Candidates restricted to the topmost overlay: the one holding focus, else highest z-index.
  _top() {
    const all = this._collect();
    if (!all.length) return all;
    const act = document.activeElement;
    let root = act && all.includes(act) ? this._root(act) : null;
    if (!root) {
      let bestZ = -Infinity;
      for (let i = 0; i < all.length; i++) {
        const r = this._root(all[i]);
        const z = parseInt(getComputedStyle(r).zIndex, 10) || 0;
        if (z >= bestZ) { bestZ = z; root = r; }
      }
    }
    let w = 0;
    for (let i = 0; i < all.length; i++) if (this._root(all[i]) === root) all[w++] = all[i];
    all.length = w;
    return all;
  }

  _focus(el) {
    if (!el.hasAttribute('tabindex') && !/^(BUTTON|A|SELECT)$/.test(el.tagName)) el.tabIndex = -1;
    el.focus({ focusVisible: true }); // show the ring even for programmatic focus where supported
  }

  _move(list, dir) {
    const act = document.activeElement;
    if (!act || !list.includes(act)) { if (list.length) this._focus(list[0]); return; }
    const a = act.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bestS = Infinity;
    for (let i = 0; i < list.length; i++) {
      const el = list[i];
      if (el === act) continue;
      const r = el.getBoundingClientRect();
      const dx = r.left + r.width / 2 - ax, dy = r.top + r.height / 2 - ay;
      // primary = distance along the pressed direction, perp = sideways drift
      const prim = dir === 0 ? -dy : dir === 1 ? dy : dir === 2 ? -dx : dx;
      const perp = dir < 2 ? Math.abs(dx) : Math.abs(dy);
      if (prim < 2) continue;
      const s = prim + perp * 2;
      if (s < bestS) { bestS = s; best = el; }
    }
    if (best) this._focus(best);
  }

  _menu(g) {
    const cur = this.cur, inp = this.input;
    const ae = document.activeElement;
    if (ae && (ae.tagName === 'TEXTAREA' || (ae.tagName === 'INPUT' && /text|search|number|password|email/.test(ae.type)))) return;

    // direction from D-pad, else left stick past 0.6; repeat 350ms then 120ms
    let dir = cur[B_UP] ? 0 : cur[B_DOWN] ? 1 : cur[B_LEFT] ? 2 : cur[B_RIGHT] ? 3 : -1;
    if (dir < 0) {
      const x = this.l[0], y = this.l[1];
      if (Math.abs(x) > 0.6 || Math.abs(y) > 0.6) dir = Math.abs(y) >= Math.abs(x) ? (y < 0 ? 0 : 1) : (x < 0 ? 2 : 3);
    }
    const now = performance.now();
    let step = false;
    if (dir !== this.menuDir) { this.menuDir = dir; this.menuNext = now + 350; step = dir >= 0; }
    else if (dir >= 0 && now >= this.menuNext) { this.menuNext = now + 120; step = true; }

    const wantA = this._edge(B_A), wantB = this._edge(B_B), wantStart = this._edge(B_START);
    if (wantStart) this._press('Escape');
    if (this._edge(B_BACK)) this._press('KeyI');

    // enter a menu: put focus on the first control once an overlay has painted
    if (!step && !wantA && !wantB && this.focusTries < 30) {
      this.focusTries++;
      const list = this._top();
      if (list.length && !list.includes(document.activeElement)) { this._focus(list[0]); this.focusTries = 30; }
      return;
    }
    if (!step && !wantA && !wantB) return;

    const list = this._top();
    if (step) this._move(list, dir);
    if (wantA) {
      const a = document.activeElement;
      if (a && list.includes(a)) a.click(); else if (list.length) this._focus(list[0]);
    }
    if (wantB) {
      // a visible Back/Cancel/Close wins; otherwise Escape, which game.js
      // already routes per state (pause, inventory, shop, quest log, ...)
      let back = null;
      for (let i = 0; i < list.length && !back; i++) {
        const el = list[i];
        if (BACK_ID_RE.test(el.id) || BACK_RE.test((el.textContent || '').trim()) || BACK_RE.test(el.getAttribute('aria-label') || '')) back = el;
      }
      if (back) back.click();
      else {
        // a real key event so ui.js document listeners see it too; keyup keeps keys clean
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
        document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', bubbles: true }));
      }
    }
  }
}
