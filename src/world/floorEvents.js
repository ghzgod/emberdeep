// Floor events (TODO 1016): shrine, secret room, trap room, vault.
// Layout is planned in dungeon.js (planFloorEvents) as plain data on
// dungeon.events, so the host's world broadcast carries it to guests. This
// module is the runtime: props, interact prompts, state changes, trap waves.
//
// game.js integration is three calls (see report): init after a floor's
// enemies exist, update once per playing frame, interactable() inside the
// dungeon interact flow. Everything else (net sync, door/wall tile changes,
// loot, buffs) is handled here.
//
// Shared state `ev.s` per event (lives on the dungeon object):
//   shrine 0 fresh / 1 used      secret 0 sealed / 1 open
//   trap   0 idle / 1 locked / 2 cleared      vault 0 locked / 1 open
import * as THREE from 'three';
import { FLOOR, pickEnemyType } from './dungeon.js';
import { TILE, tileToWorld, setWallCellStage } from './meshbuilder.js';
import { makeGlowTexture } from './textures.js';
import { generateGear } from '../entities/loot.js';
import { Enemy } from '../entities/enemies.js';
import { net } from '../net/net.js';
import { audio } from '../core/audio.js';

const TRAP_WAVES = 3;
const BLESS_SECS = 60;

// ---- shared resources (flagged so game.js disposeDeep never frees them) ----
let _res = null;
function res() {
  if (_res) return _res;
  const sh = (o) => { o.userData.shared = true; return o; };
  const glowTex = sh(makeGlowTexture());
  const glow = (color, opacity) => sh(new THREE.SpriteMaterial({
    map: glowTex, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity,
  }));
  _res = {
    altarBase: sh(new THREE.CylinderGeometry(0.55, 0.7, 0.5, 8)),
    altarTop: sh(new THREE.CylinderGeometry(0.4, 0.5, 0.22, 8)),
    crystal: sh(new THREE.OctahedronGeometry(0.28)),
    chestBody: sh(new THREE.BoxGeometry(0.9, 0.55, 0.6)),
    chestLid: sh(new THREE.BoxGeometry(0.9, 0.25, 0.6)),
    chestTrim: sh(new THREE.BoxGeometry(0.94, 0.1, 0.64)),
    gateNS: sh(new THREE.BoxGeometry(TILE * 0.95, 2.4, 0.3)), // v:true, spans X
    gateEW: sh(new THREE.BoxGeometry(0.3, 2.4, TILE * 0.95)),
    stone: sh(new THREE.MeshStandardMaterial({ color: 0x77716a, roughness: 0.95, flatShading: true })),
    crystalLive: sh(new THREE.MeshStandardMaterial({ color: 0x9ff2ff, emissive: 0x39c8e8, emissiveIntensity: 1.6, roughness: 0.3, flatShading: true })),
    crystalDead: sh(new THREE.MeshStandardMaterial({ color: 0x3a4146, roughness: 0.9, flatShading: true })),
    wood: sh(new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.75 })),
    gold: sh(new THREE.MeshStandardMaterial({ color: 0xd8b04a, emissive: 0x6a4a10, emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.4 })),
    trapGate: sh(new THREE.MeshStandardMaterial({ color: 0x2a2522, emissive: 0x701808, emissiveIntensity: 0.9, roughness: 0.7 })),
    vaultDoor: sh(new THREE.MeshStandardMaterial({ color: 0x4a4038, emissive: 0x6a4a10, emissiveIntensity: 0.7, metalness: 0.5, roughness: 0.5 })),
    glowCyan: glow(0x59d8f0, 0.6),
    glowGold: glow(0xffd27a, 0.5),
  };
  return _res;
}

// ---- module runtime state (one floor at a time; init resets it) ----
let _on = false;
let _owner = null;      // dungeonMeshes the props belong to; mismatch = stale floor
let _game = null;
let _rts = [];          // runtime wrapper per dungeon.events entry
let _hasKey = false;
let _elite = null;
let _hasVault = false;
let _t = 0;
let _netBound = false;
const _wave = [];       // live trap-wave enemies (host only)
let _idle = 0;          // seconds with no hero near the active trap room
let _inRoom = false;    // scratch for trap hero scan

const tileKey = (x, y) => `${x},${y}`;
const floater = (game, text) => game.ui?.floaters?.spawn(game.player.pos, text, 'xp');

function makeChest(grp, game, tile, rarity, hidden) {
  const R = res();
  const w = tileToWorld(tile.x, tile.y);
  const g = new THREE.Group();
  const body = new THREE.Mesh(R.chestBody, R.wood); body.position.y = 0.28;
  const trim = new THREE.Mesh(R.chestTrim, R.gold); trim.position.y = 0.5;
  const lid = new THREE.Group(); lid.position.set(0, 0.55, -0.3); // hinge at the back edge
  const lidMesh = new THREE.Mesh(R.chestLid, R.wood); lidMesh.position.set(0, 0.125, 0.3);
  lid.add(lidMesh);
  const glow = new THREE.Sprite(R.glowGold); glow.scale.setScalar(1.8); glow.position.y = 0.7;
  g.add(body, trim, lid, glow);
  g.position.set(w.x, game.dungeon.heights?.[tile.y]?.[tile.x] || 0, w.z);
  g.visible = !hidden;
  grp.add(g);
  const c = { g, lid, glow, x: w.x, z: w.z, rarity, opened: false, cand: null };
  c.cand = { label: 'Open chest', icon: '', action: () => openChest(c) };
  return c;
}

function openChest(c) {
  const game = _game;
  if (!game || c.opened || !c.g.visible) return;
  c.opened = true;
  c.lid.rotation.x = -1.2;
  c.glow.visible = false;
  audio.play('chest_open', { pos: { x: c.x, z: c.z } });
  game.particles.burst(c.x, 0.8, c.z, 18, 0xe8c05a, { speed: 2.6, life: 0.6 });
  // loot is personal per player, like chest and death loot elsewhere
  const gold = 14 + Math.round(Math.random() * 10 * game.floor);
  for (let i = 0; i < 3; i++) game.loot.dropGold(c.x, c.z, Math.round(gold / 3));
  game.loot.dropGear(c.x + 0.6, c.z, generateGear(game.floor, c.rarity, game.player.classId, { equipped: game.player.equipped }));
  if (Math.random() < 0.5) game.loot.dropPotion(c.x - 0.6, c.z);
}

// ---------------- init ----------------
export function init(game) {
  _on = false; _rts = []; _wave.length = 0; _idle = 0; _t = 0; _elite = null; _hasVault = false;
  _owner = null; _game = null;
  const d = game.dungeon, dm = game.dungeonMeshes;
  if (!d?.events?.length || !dm || game.inTown || game.inTavern) return;
  _game = game; _owner = dm; _on = true;
  if (!_netBound) {
    _netBound = true;
    net.on('fevt', (msg, from) => {
      if (!_on || !_game || _game.dungeonMeshes !== _owner) return;
      setState(_game, msg.i, msg.s, true);
      if (net.isHost) net.sendExcept(msg, from); // relay to the other guests
    });
  }
  const R = res();
  const grp = new THREE.Group();
  dm.group.add(grp); // freed by disposeDeep on floor teardown (shared bits are flagged)

  d.events.forEach((ev, i) => {
    const rt = { ev, i, chests: [], gates: [], crystal: null, glow: null, door: null, cand: null, wave: 0, wx: 0, wz: 0 };
    if (ev.type === 'shrine') {
      const w = tileToWorld(ev.x, ev.y);
      rt.wx = w.x; rt.wz = w.z;
      const g = new THREE.Group();
      const base = new THREE.Mesh(R.altarBase, R.stone); base.position.y = 0.25;
      const top = new THREE.Mesh(R.altarTop, R.stone); top.position.y = 0.61;
      rt.crystal = new THREE.Mesh(R.crystal, R.crystalLive); rt.crystal.position.y = 1.2;
      rt.glow = new THREE.Sprite(R.glowCyan); rt.glow.scale.setScalar(2.6); rt.glow.position.y = 1.2;
      g.add(base, top, rt.crystal, rt.glow);
      g.position.set(w.x, d.heights?.[ev.y]?.[ev.x] || 0, w.z);
      grp.add(g);
      rt.cand = { label: 'Pray at the shrine', icon: '', action: () => useShrine(rt) };
    } else if (ev.type === 'secret') {
      const w = tileToWorld(ev.x, ev.y);
      rt.wx = w.x; rt.wz = w.z;
      rt.chests.push(makeChest(grp, game, ev.chest, 'epic', ev.s === 0));
      if (ev.s === 0 && d.grid[ev.y][ev.x] !== FLOOR) setWallCellStage(dm, d, ev.x, ev.y, 1); // cracked marker
    } else if (ev.type === 'trap') {
      for (const gt of ev.gates) {
        const m = new THREE.Mesh(gt.v ? R.gateNS : R.gateEW, R.trapGate);
        const w = tileToWorld(gt.x, gt.y);
        m.position.set(w.x, 1.2, w.z);
        grp.add(m);
        rt.gates.push(m);
      }
      rt.chests.push(makeChest(grp, game, ev.chest, 'epic', ev.s !== 2));
    } else if (ev.type === 'vault') {
      _hasVault = true;
      const w = tileToWorld(ev.x, ev.y);
      rt.wx = w.x; rt.wz = w.z;
      rt.door = new THREE.Mesh(ev.v ? R.gateNS : R.gateEW, R.vaultDoor);
      rt.door.position.set(w.x, 1.2, w.z);
      grp.add(rt.door);
      ev.chests.forEach((c, k) => rt.chests.push(makeChest(grp, game, c, k === 0 ? 'epic' : null, ev.s === 0)));
      rt.cand = { label: '', icon: '', action: () => useVaultDoor(rt) };
    }
    _rts.push(rt);
    apply(game, rt, false);
  });

  // The elite that guards the stairs carries the vault key. A floor that was
  // already cleared has no elite, so the key is simply granted.
  _elite = game.enemies.find((e) => e.elite && !e.dead) || null;
  _hasKey = !_elite;
}

// ---------------- state ----------------
function setState(game, i, s, remote) {
  const rt = _rts[i];
  if (!rt || rt.ev.s === s) return;
  rt.ev.s = s;
  game.onFloorEvent?.(rt.ev.type, s, remote); // achievements + bounties
  apply(game, rt, true);
  game.ui?.minimap?.refreshTile(rt.ev.type === 'secret' ? rt.ev.x : null, rt.ev.y);
  if (!remote && net.active) net.send({ t: 'fevt', i, s });
}

// Idempotent: also called at init to replay state that came in with the dungeon.
function apply(game, rt, fx) {
  const ev = rt.ev, d = game.dungeon, dm = game.dungeonMeshes, R = res();
  if (ev.type === 'shrine') {
    const used = ev.s === 1;
    rt.crystal.material = used ? R.crystalDead : R.crystalLive;
    rt.glow.visible = !used;
  } else if (ev.type === 'secret') {
    if (ev.s !== 1) return;
    setWallCellStage(dm, d, ev.x, ev.y, 3); // swaps the mesh and sets the tile to FLOOR
    d.grid[ev.y][ev.x] = FLOOR;             // also covers a guest whose wall is not a tracked cell
    (game.destroyedWallsSession && (game.destroyedWallsSession[game.floor] ||= new Set()))?.add(tileKey(ev.x, ev.y));
    game.openedDoors.add('s:' + tileKey(ev.x, ev.y)); // bump the size so the enemy flow field rebuilds
    rt.chests[0].g.visible = true;
    if (fx) {
      game.particles.burst(rt.wx, 1.0, rt.wz, 16, 0x8a8590, { speed: 4.2, life: 0.5, size: 0.14, up: 1.1 });
      audio.play('golem_slam', { pos: { x: rt.wx, z: rt.wz }, volume: 0.8, rate: 0.85 });
      floater(game, 'A hidden chamber');
    }
  } else if (ev.type === 'vault') {
    if (ev.s !== 1) return;
    rt.door.visible = false;
    game.openedDoors.add(tileKey(ev.x, ev.y));
    for (const c of rt.chests) c.g.visible = true;
    if (fx) { audio.play('door_open', { pos: { x: rt.wx, z: rt.wz } }); floater(game, 'Vault unlocked'); }
  } else if (ev.type === 'trap') {
    const locked = ev.s === 1;
    for (let k = 0; k < ev.gates.length; k++) {
      const key = tileKey(ev.gates[k].x, ev.gates[k].y);
      if (locked) game.openedDoors.delete(key); else game.openedDoors.add(key); // size change rebuilds the flow field
      rt.gates[k].visible = locked;
    }
    if (ev.s === 2) rt.chests[0].g.visible = true;
    if (fx) {
      if (locked) { audio.play('door_open', { volume: 0.9, rate: 0.7 }); floater(game, 'The doors seal!'); }
      else if (ev.s === 2) { audio.play('door_open'); floater(game, 'Trial complete'); }
    }
  }
}

function useShrine(rt) {
  const game = _game, p = game?.player;
  if (!p || rt.ev.s !== 0) return;
  const pick = Math.floor(Math.random() * 3);
  if (pick === 0) {
    p.addBuff({ id: 'shrine_dmg', duration: BLESS_SECS, damageMult: 1.2 });
    floater(game, 'Blessing of Might: +20% damage');
  } else if (pick === 1) {
    // the player's move speed multiplies every status.slow.mult, so a mult above 1 is haste
    p.addStatus({ slow: { mult: 1.15, duration: BLESS_SECS }, duration: BLESS_SECS });
    floater(game, 'Blessing of Haste: +15% speed');
  } else {
    p.addBuff({ id: 'shrine_regen', duration: BLESS_SECS }); // ticked in update()
    floater(game, 'Blessing of Renewal: regeneration');
  }
  game.particles.burst(rt.wx, 1.2, rt.wz, 22, 0x7fe8ff, { speed: 3, life: 0.8, size: 0.1, up: 1.2 });
  audio.play('chest_open', { pos: { x: rt.wx, z: rt.wz }, volume: 0.5, rate: 1.4 });
  setState(game, rt.i, 1, false);
}

function useVaultDoor(rt) {
  if (!_hasKey) { floater(_game, 'The door will not budge'); return; }
  setState(_game, rt.i, 1, false);
}

// ---------------- trap waves (host authoritative) ----------------
function spawnWave(game, rt) {
  const n = Math.min(10, 3 + Math.min(4, Math.floor(game.floor / 4)) + rt.wave + (rt.wave === TRAP_WAVES - 1 ? 2 : 0));
  const r = rt.ev.room;
  const mp = 1 + 0.5 * (net.playerCount - 1);
  _wave.length = 0;
  for (let k = 0, tries = 0; k < n && tries < n * 12; tries++) {
    const tx = r.x + 1 + Math.floor(Math.random() * (r.w - 2));
    const ty = r.y + 1 + Math.floor(Math.random() * (r.h - 2));
    if (game.dungeon.grid[ty][tx] !== FLOOR) continue;
    const w = tileToWorld(tx, ty);
    // keep spawns off the hero's feet
    if (Math.hypot(game.player.pos.x - w.x, game.player.pos.z - w.z) < 3) continue;
    const e = new Enemy(pickEnemyType(game.floor), game.floor);
    e.pos.set(w.x, 0, w.z);
    e.mesh.position.copy(e.pos);
    e.state = 'chase';
    e.netId = ++game.netEnemySeq;
    game.applyMpScaling(e, mp);
    game.scene.add(e.mesh);
    game.enemies.push(e);
    _wave.push(e);
    game.particles.burst(w.x, 0.6, w.z, 14, 0xb35eff, { speed: 3, life: 0.5 });
    if (net.isHost) net.send({ t: 'espawn', e: game.serializeEnemy(e) });
    k++;
  }
  audio.play('boss_roar', { volume: 0.5, rate: 1.4 });
  floater(game, `Wave ${rt.wave + 1} of ${TRAP_WAVES}`);
}

function scanHero(x, y, dead, away, r, pad) {
  if (dead || away) return;
  const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
  if (tx >= r.x + pad && tx < r.x + r.w - pad && ty >= r.y + pad && ty < r.y + r.h - pad) _inRoom = true;
}
let _scanRoom = null, _scanPad = 1;
function scanRemote(rp) { scanHero(rp.target.x, rp.target.z, rp.dead, rp.away, _scanRoom, _scanPad); }

function heroInRoom(game, r, pad) {
  _inRoom = false; _scanRoom = r; _scanPad = pad;
  const p = game.player;
  scanHero(p.pos.x, p.pos.z, p.dead, false, r, pad);
  if (!_inRoom && net.active && game.remotePlayers?.size) game.remotePlayers.forEach(scanRemote);
  return _inRoom;
}

function updateTrap(game, rt, dt) {
  const ev = rt.ev;
  if (ev.s === 2) return;
  if (net.active && !net.isHost) return; // guests mirror state through 'fevt'
  if (ev.s === 0) {
    if (heroInRoom(game, ev.room, 1)) {
      rt.wave = 0; _idle = 0;
      setState(game, rt.i, 1, false);
      spawnWave(game, rt);
    }
    return;
  }
  // locked: next wave once the current one is dead
  let alive = false;
  for (let k = 0; k < _wave.length; k++) if (!_wave[k].dead) { alive = true; break; }
  if (!alive) {
    rt.wave++;
    if (rt.wave >= TRAP_WAVES) { _wave.length = 0; setState(game, rt.i, 2, false); return; }
    spawnWave(game, rt);
    return;
  }
  // nobody left to fight (all heroes dead or gone): release the doors and reset
  _idle = heroInRoom(game, ev.room, 0) ? 0 : _idle + dt;
  if (_idle > 20) { _wave.length = 0; rt.wave = 0; _idle = 0; setState(game, rt.i, 0, false); }
}

// ---------------- per frame ----------------
export function update(game, dt) {
  if (!_on || game.dungeonMeshes !== _owner || !game.player) return;
  const p = game.player;
  _t += dt;
  // vault key: dropped by the stairs elite (a flag, not an inventory item)
  if (_hasVault && !_hasKey && _elite && _elite.dead) {
    _hasKey = true;
    floater(game, 'Vault key found');
  }
  // Renewal blessing: 1.5% max health per second while its marker buff lives
  for (let i = 0; i < p.buffs.length; i++) {
    if (p.buffs[i].id === 'shrine_regen' && !p.dead && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.015 * dt);
  }
  for (let i = 0; i < _rts.length; i++) {
    const rt = _rts[i], ev = rt.ev;
    if (ev.type === 'shrine') {
      if (ev.s === 0) { rt.crystal.rotation.y += dt * 1.2; rt.crystal.position.y = 1.2 + Math.sin(_t * 2 + i) * 0.06; }
    } else if (ev.type === 'secret') {
      if (ev.s === 0) {
        // opened by hitting it (game.js 3-hit path flips the tile) or by pressing against it
        if (game.dungeon.grid[ev.y][ev.x] === FLOOR || (!p.dead && Math.hypot(p.pos.x - rt.wx, p.pos.z - rt.wz) < 1.4)) setState(game, i, 1, false);
      }
    } else if (ev.type === 'trap') {
      updateTrap(game, rt, dt);
    } else if (ev.type === 'vault') {
      if (ev.s === 0) rt.cand.label = _hasKey ? 'Unlock the vault' : 'Vault locked: slay the elite for the key';
    }
  }
}

// Returns an interact candidate ({label, icon, action}, cached, no allocation)
// for the nearest event prop in reach, else null.
export function interactable(game) {
  if (!_on || game.dungeonMeshes !== _owner || !game.player || game.player.dead) return null;
  const p = game.player;
  for (let i = 0; i < _rts.length; i++) {
    const rt = _rts[i], ev = rt.ev;
    if (rt.cand && ev.s === 0 && (ev.type === 'shrine' || ev.type === 'vault')
      && Math.hypot(p.pos.x - rt.wx, p.pos.z - rt.wz) < 2.1) return rt.cand;
    for (let k = 0; k < rt.chests.length; k++) {
      const c = rt.chests[k];
      if (!c.opened && c.g.visible && Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < 1.7) return c.cand;
    }
  }
  return null;
}
