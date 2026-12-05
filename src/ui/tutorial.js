// First-run floor 1 coach card (TODO 1021). One small card, one sentence per
// step, each step advancing on the real action. Persisted per save slot as
// game.tutorialDone (the main session saves/loads that flag).
//
// Integration surface:
//   Tutorial.update(game, dt)   once per playing frame (allocation-free; also
//                               starts and tears the card down by itself)
//   Tutorial.onEvent(game, kind) kind: 'attack' | 'ability' | 'dodge' |
//                               'potion' | 'pickup' | 'stairs-near'
//   Tutorial.skip(game)         the Skip button calls this
import { isTouchDevice } from '../core/touch.js';
import { tileToWorld } from '../world/meshbuilder.js';

const STEPS = ['move', 'attack', 'ability', 'dodge', 'pickup', 'stairs'];
const MOVE_NEED_SQ = 2.5 * 2.5;   // world units walked before "move" completes
const STAIRS_NEAR_SQ = 3.5 * 3.5;
const HURT_FRAC = 0.6;

const st = {
  active: false,
  idx: 0,            // index into STEPS
  potionShown: false, // the hurt-potion interrupt is on screen
  potionDone: false,
  hidden: false,
  ax: 0, az: 0,      // movement anchor
  sx: 0, sz: 0, hasStairs: false, dungeonRef: null,
  root: null, count: null, text: null, chip: null, skipBtn: null,
};

function mode(game) {
  if (game.touch?.enabled || isTouchDevice()) return 'touch';
  if (game.input?.gamepad?.count > 0) return 'pad';
  return 'key';
}

function keyChip(game, code) {
  return game.ui?.keyLabel ? game.ui.keyLabel(code) : String(code || '');
}

// [sentence, chip text or ''] for the current step, phrased for the input mode.
function copyFor(game, step) {
  const m = mode(game);
  const kb = game.settings?.keybinds || {};
  switch (step) {
    case 'move':
      if (m === 'touch') return ['Drag the left side of the screen to move.', ''];
      if (m === 'pad') return ['Push the left stick to move.', 'L Stick'];
      return ['Move around.', [kb.moveUp, kb.moveLeft, kb.moveDown, kb.moveRight].map((c) => keyChip(game, c)).join(' ')];
    case 'attack':
      if (m === 'touch') return ['Tap the big button to attack.', ''];
      if (m === 'pad') return ['Pull the right trigger to attack.', 'RT'];
      if (game.settings?.mouseAttack === false) return ['Attack with your basic attack.', ''];
      return ['Click in the world to attack toward the cursor.', 'Left click'];
    case 'ability':
      if (m === 'touch') return ['Tap an ability button to cast.', ''];
      if (m === 'pad') return ['Press X to use your first ability.', 'X'];
      return ['Use your first ability.', keyChip(game, kb.ability1)];
    case 'dodge':
      if (m === 'touch') return ['Dodge roll to slip out of danger.', ''];
      if (m === 'pad') return ['Press B to dodge roll.', 'B'];
      return ['Dodge roll to slip out of danger.', keyChip(game, kb.dodge)];
    case 'potion':
      if (m === 'touch') return ['You are hurt. Tap the potion button to heal.', ''];
      if (m === 'pad') return ['You are hurt. Press D-pad up to drink a potion.', 'D-pad Up'];
      return ['You are hurt. Drink a potion to heal.', keyChip(game, kb.potion)];
    case 'pickup':
      return ['Walk over loot on the ground to pick it up.', ''];
    case 'stairs':
      return ['The stairs unseal once 70% of the floor is culled. Then walk to them.', ''];
    default:
      return ['', ''];
  }
}

function build() {
  const root = document.createElement('div');
  root.className = 'tut-card';
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');
  const head = document.createElement('div');
  head.className = 'tut-head';
  const count = document.createElement('span');
  count.className = 'tut-count';
  const skipBtn = document.createElement('button');
  skipBtn.type = 'button';
  skipBtn.className = 'tut-skip';
  skipBtn.textContent = 'Skip tutorial';
  head.append(count, skipBtn);
  const body = document.createElement('div');
  body.className = 'tut-body';
  const text = document.createElement('span');
  text.className = 'tut-text';
  const chip = document.createElement('span');
  chip.className = 'key-chip tut-chip';
  body.append(text, chip);
  root.append(head, body);
  st.root = root; st.count = count; st.text = text; st.chip = chip; st.skipBtn = skipBtn;
  return root;
}

function render(game, step) {
  const [line, chipText] = copyFor(game, step);
  st.text.textContent = line;
  st.chip.textContent = chipText;
  st.chip.style.display = chipText ? '' : 'none';
  st.count.textContent = step === 'potion'
    ? 'Tip'
    : `Step ${st.idx + 1} of ${STEPS.length}`;
}

function currentStep() { return st.potionShown ? 'potion' : STEPS[st.idx]; }

function begin(game) {
  const host = document.getElementById('hud') || document.body;
  host.appendChild(build());
  st.skipBtn.addEventListener('click', () => Tutorial.skip(game));
  st.active = true;
  st.idx = 0; st.potionShown = false; st.potionDone = false; st.hidden = false;
  const p = game.player;
  st.ax = p.pos.x; st.az = p.pos.z;
  st.dungeonRef = null;
  render(game, STEPS[0]);
}

function teardown() {
  if (st.root) st.root.remove();
  st.root = st.count = st.text = st.chip = st.skipBtn = null;
  st.active = false;
  st.dungeonRef = null;
}

function finish(game) {
  game.tutorialDone = true;
  teardown();
  if (typeof game.requestSave === 'function') game.requestSave();
}

function advance(game) {
  st.idx++;
  if (st.idx >= STEPS.length) { finish(game); return; }
  if (STEPS[st.idx] === 'move') { const p = game.player; st.ax = p.pos.x; st.az = p.pos.z; }
  if (!st.potionShown) render(game, STEPS[st.idx]);
}

export const Tutorial = {
  get active() { return st.active; },

  skip(game) { if (st.active) finish(game); },

  onEvent(game, kind) {
    if (!st.active || game.tutorialDone) return;
    if (kind === 'potion') {
      if (st.potionShown) { st.potionShown = false; st.potionDone = true; render(game, STEPS[st.idx]); }
      return;
    }
    if (st.potionShown) return; // finish the hurt tip first (it self-clears on heal)
    const step = STEPS[st.idx];
    if ((kind === 'attack' && step === 'attack')
      || (kind === 'ability' && step === 'ability')
      || (kind === 'dodge' && step === 'dodge')
      || (kind === 'pickup' && step === 'pickup')
      || (kind === 'stairs-near' && step === 'stairs')) advance(game);
  },

  update(game, dt) {
    if (game.tutorialDone) { if (st.active) teardown(); return; }
    const p = game.player;
    // Floor 1 of a dungeon visit only, with a living hero.
    if (!p || game.inTown || game.floor !== 1 || !game.dungeon || game._loading || p.dead) {
      if (st.active) teardown();
      return;
    }
    if (game.state !== 'playing') {
      if (st.active && !st.hidden) { st.root.style.display = 'none'; st.hidden = true; }
      return;
    }
    if (!st.active) begin(game);
    else if (st.hidden) { st.root.style.display = ''; st.hidden = false; }

    // keep the cached stairs position in step with the current dungeon
    if (st.dungeonRef !== game.dungeon) {
      st.dungeonRef = game.dungeon;
      const s = game.dungeon.stairs;
      st.hasStairs = !!s;
      if (s) { const w = tileToWorld(s.x, s.y); st.sx = w.x; st.sz = w.z; }
    }

    const step = STEPS[st.idx];
    if (step === 'move') {
      const dx = p.pos.x - st.ax, dz = p.pos.z - st.az;
      if (dx * dx + dz * dz > MOVE_NEED_SQ) advance(game);
    }

    // hurt-potion interrupt: only after the dodge step, only below 60% hp
    if (st.active && !st.potionDone && st.idx >= 4) {
      const hurt = p.hp < p.maxHp * HURT_FRAC && p.potions > 0;
      if (hurt && !st.potionShown) { st.potionShown = true; render(game, 'potion'); }
      else if (!hurt && st.potionShown) { st.potionShown = false; render(game, STEPS[st.idx]); }
    }

    if (st.active && !st.potionShown && STEPS[st.idx] === 'stairs' && st.hasStairs) {
      const dx = p.pos.x - st.sx, dz = p.pos.z - st.sz;
      if (dx * dx + dz * dz < STAIRS_NEAR_SQ) advance(game);
    }
  },
};
