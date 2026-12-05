// Procedural dungeon: room-scatter + L-corridors on a tile grid.
// Tile values:
export const VOID = 0, FLOOR = 1, WALL = 2, DOOR = 3, PIT = 4, CHASM = 5, BRIDGE = 6, RUBBLE = 7;
// Cosmetic-walkable floor height range (world units) for seeded daises/sunken
// patches, and the town flagstone plaza height. These are the single source
// of truth for both the seeded height field below and the raised-tile visual
// offsets in meshbuilder.js (imported there), so the visible geometry and the
// heightAt() sampler in game.js never disagree about how high a tile sits.
export const DAIS_MIN = 0.15, DAIS_MAX = 0.35;
export const SUNK_MIN = -0.25, SUNK_MAX = -0.1;
export const TOWN_PLAZA_HEIGHT = 0.05;
// CHASM = impassable dark abyss; BRIDGE = walkable plank over a chasm;
// RUBBLE = a broken/crumbled wall (still blocks, rendered as debris).

import { floorRng } from './textures.js';

const GRID = 48;

// Not every floor should be the same brick-wall maze. An archetype is picked
// deterministically per floor (so revisiting a floor keeps its character)
// and only shapes room layout + dressing — corridors, doors, walls, and the
// spawn/stairs pathing logic downstream are identical regardless of which
// archetype carved the rooms.
function pickArchetype(floor) {
  const rng = floorRng(floor);
  const roll = rng();
  if (roll < 0.58) return 'standard';
  if (roll < 0.74) return 'cavern';
  if (roll < 0.88) return 'cathedral';
  return 'courtyard';
}

function rand(min, max) { return min + Math.random() * (max - min); }
function randInt(min, max) { return Math.floor(rand(min, max + 1)); }

function roomsOverlap(a, b, pad = 2) {
  return a.x - pad < b.x + b.w + pad && a.x + a.w + pad > b.x - pad &&
         a.y - pad < b.y + b.h + pad && a.y + a.h + pad > b.y - pad;
}

function roomCenter(r) {
  return { x: Math.floor(r.x + r.w / 2), y: Math.floor(r.y + r.h / 2) };
}

// Five acts of ten floors; every act's 10th floor is a boss arena.
export function generateDungeon(floor) {
  const actFloor = floor <= 50 ? ((floor - 1) % 10) + 1 : 0;
  if (actFloor === 10) return generateBossFloor(floor);

  const grid = Array.from({ length: GRID }, () => new Array(GRID).fill(VOID));
  const rooms = [];
  const archetype = pickArchetype(floor);
  const decor = { archetype };
  if (archetype === 'cavern') generateCavernRooms(grid, rooms, decor);
  else if (archetype === 'cathedral') generateCathedralRooms(grid, rooms, decor);
  else generateStandardRooms(grid, rooms);

  // Connect each room to the next (sorted for locality) with L corridors.
  const sorted = [...rooms].sort((a, b) => (a.x + a.y) - (b.x + b.y));
  const doorSpots = [];
  for (let i = 1; i < sorted.length; i++) {
    const a = roomCenter(sorted[i - 1]);
    const b = roomCenter(sorted[i]);
    const horizFirst = Math.random() < 0.5;
    carveCorridor(grid, a, b, horizFirst, doorSpots);
  }
  // A couple of extra loops so it isn't a pure chain.
  for (let i = 0; i < 2 && sorted.length > 4; i++) {
    const a = roomCenter(sorted[randInt(0, sorted.length - 1)]);
    const b = roomCenter(sorted[randInt(0, sorted.length - 1)]);
    carveCorridor(grid, a, b, Math.random() < 0.5, doorSpots);
  }

  // Walls: any VOID adjacent (8-way) to FLOOR becomes WALL.
  addWalls(grid);

  // Spawn room and stairs room: pick the farthest-apart pair.
  let best = { d: -1, a: rooms[0], b: rooms[rooms.length - 1] };
  for (const r1 of rooms) for (const r2 of rooms) {
    const c1 = roomCenter(r1), c2 = roomCenter(r2);
    const d = (c1.x - c2.x) ** 2 + (c1.y - c2.y) ** 2;
    if (d > best.d) best = { d, a: r1, b: r2 };
  }
  const spawnRoom = best.a, stairsRoom = best.b;
  const spawn = roomCenter(spawnRoom);
  const stairs = roomCenter(stairsRoom);

  // Never drop the descend stairs on top of the spawn / return-to-town portal.
  // Open archetypes (one big cavern hall) collapse the farthest-room pair to a
  // single point, so if spawn and stairs land close, push the stairs to the
  // farthest floor tile instead (the opposite end of the open space).
  if (Math.hypot(spawn.x - stairs.x, spawn.y - stairs.y) < 10) {
    let far = stairs, fd = -1;
    for (let y = 1; y < GRID - 1; y++) {
      for (let x = 1; x < GRID - 1; x++) {
        if (grid[y][x] !== FLOOR) continue;
        const d = (x - spawn.x) ** 2 + (y - spawn.y) ** 2;
        if (d > fd) { fd = d; far = { x, y }; }
      }
    }
    stairs.x = far.x; stairs.y = far.y;
  }

  // Doors: narrow corridor tiles adjacent to a room edge (subset, for flavor).
  const doors = pickDoors(grid, doorSpots, spawn, stairs);
  for (const d of doors) grid[d.y][d.x] = DOOR;

  // Carve chasms with plank BRIDGES across a couple of large rooms — a dark
  // abyss below, crossed by a plus-shaped walkway so the room stays passable.
  const chasmRooms = rooms.filter((r) =>
    r !== spawnRoom && r !== stairsRoom && r !== decor.naveRoom && r !== decor.hallRoom && r.w >= 7 && r.h >= 7);
  shuffle(chasmRooms);
  const chasmTiles = [], bridgeTiles = [];
  for (const r of chasmRooms.slice(0, floor >= 2 ? 2 : 1)) {
    const cxr = Math.floor(r.x + r.w / 2), cyr = Math.floor(r.y + r.h / 2);
    for (let y = r.y + 1; y < r.y + r.h - 1; y++) {
      for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
        if (grid[y][x] !== FLOOR) continue;
        // keep a 2-wide plus-shaped bridge through the room centre
        const onBridge = Math.abs(x - cxr) <= 1 || Math.abs(y - cyr) <= 1;
        if (onBridge) { grid[y][x] = BRIDGE; bridgeTiles.push({ x, y }); }
        else { grid[y][x] = CHASM; chasmTiles.push({ x, y }); }
      }
    }
  }

  // Broken walls: crumble a fraction of walls into rubble piles (still solid).
  const rubbleWalls = [];
  for (let y = 1; y < GRID - 1; y++) {
    for (let x = 1; x < GRID - 1; x++) {
      if (grid[y][x] === WALL && rand(0, 1) < 0.06) {
        // only crumble walls that border floor, for visible destruction
        const bordersFloor = [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy]) => grid[y+dy]?.[x+dx] === FLOOR || grid[y+dy]?.[x+dx] === BRIDGE);
        if (bordersFloor) { grid[y][x] = RUBBLE; rubbleWalls.push({ x, y }); }
      }
    }
  }

  // Ruined courtyard archetype: one room gets most of its perimeter walls
  // crumbled to half-height rubble (still blocks movement, but the camera
  // reads over it), so it feels like a broken-open ruin rather than a maze
  // room. Extra interior rubble piles are added later once that array exists.
  let courtyardRoom = null, courtyardExtraRubble = [];
  if (archetype === 'courtyard') {
    courtyardRoom = rooms.find((r) => r !== spawnRoom && r !== stairsRoom) || null;
    if (courtyardRoom) {
      const r = courtyardRoom;
      for (let y = r.y - 1; y <= r.y + r.h; y++) {
        for (let x = r.x - 1; x <= r.x + r.w; x++) {
          if (grid[y]?.[x] !== WALL) continue;
          const onPerimeter = y === r.y - 1 || y === r.y + r.h || x === r.x - 1 || x === r.x + r.w;
          if (!onPerimeter) continue;
          if (rand(0, 1) < 0.55) { grid[y][x] = RUBBLE; rubbleWalls.push({ x, y }); }
        }
      }
      for (let i = 0; i < 6; i++) {
        const rx = r.x + randInt(1, r.w - 2), ry = r.y + randInt(1, r.h - 2);
        if (grid[ry]?.[rx] === FLOOR) courtyardExtraRubble.push({ x: rx, y: ry });
      }
    }
  }

  // Destructible interior walls: a wall cell whose OPPOSITE sides (both N/S,
  // or both E/W) are walkable floor/bridge separates two open areas, so
  // breaking it can never breach the dungeon's sealed outer boundary — a
  // perimeter wall always has void/edge on one side and fails this test
  // automatically. Computed on the FINAL grid (after rubble/courtyard
  // crumbling above), never on doors (a separate tile value) or boss/town
  // floors (this function only runs for the standard room-and-corridor
  // dungeon, not generateBossFloor/generateTown below).
  const isBreachOpen = (t) => t === FLOOR || t === BRIDGE;
  const destructibleWalls = new Set();
  for (let y = 1; y < GRID - 1; y++) {
    for (let x = 1; x < GRID - 1; x++) {
      if (grid[y][x] !== WALL) continue;
      const vertOpen = isBreachOpen(grid[y - 1][x]) && isBreachOpen(grid[y + 1][x]);
      const horizOpen = isBreachOpen(grid[y][x - 1]) && isBreachOpen(grid[y][x + 1]);
      if (vertOpen || horizOpen) destructibleWalls.add(`${x},${y}`);
    }
  }

  const isOpen = (t) => t === FLOOR || t === BRIDGE || t === DOOR;
  // nudge a tile onto solid ground if it landed on a chasm
  const solidNear = (x, y) => {
    if (isOpen(grid[y]?.[x])) return { x, y };
    for (let rad = 1; rad <= 3; rad++)
      for (let dy = -rad; dy <= rad; dy++)
        for (let dx = -rad; dx <= rad; dx++)
          if (isOpen(grid[y + dy]?.[x + dx])) return { x: x + dx, y: y + dy };
    return { x, y };
  };

  // Torches on wall tiles that face floor, spaced out.
  const torches = placeTorches(grid);

  // Chests: 2-4, in rooms that aren't spawn/stairs, not blocking centers.
  const chests = [];
  const chestRooms = rooms.filter((r) => r !== spawnRoom && r !== stairsRoom);
  const chestCount = Math.min(chestRooms.length, randInt(2, 4));
  shuffle(chestRooms);
  for (let i = 0; i < chestCount; i++) {
    const r = chestRooms[i];
    chests.push(solidNear(r.x + randInt(1, r.w - 2), r.y + randInt(1, r.h - 2)));
  }

  // Enemy spawns, count scaled by depth. Two rules keep the entrance sane no
  // matter the archetype: (1) a CLEAR radius around the spawn/return portal is
  // always enemy-free, so nothing (least of all a boss) greets you on the way
  // in; (2) an open spawn hall (the cavern archetype makes the spawn room huge)
  // still gets populated in its far reaches, so it is never a dead empty room.
  const enemies = [];
  const af = ((floor - 1) % 10) + 1;
  const minibossFloor = af === 3 || af === 6 || af === 9;
  const CLEAR = 7; // tiles kept clear around the spawn portal
  const farFromSpawn = (x, y) => Math.hypot(x - spawn.x, y - spawn.y) > CLEAR;
  let minibossPlaced = false;
  for (const r of rooms) {
    let count = Math.min(10, randInt(2, 4) + Math.floor(Math.min(floor, 12) / 2));
    if (r === stairsRoom) count += 2;
    // a large open spawn hall should still be populated, just not at the door
    if (r === spawnRoom) count = Math.max(count, Math.floor((r.w * r.h) / 40));
    let placed = 0, tries = 0;
    while (placed < count && tries < count * 8) {
      tries++;
      const sp = solidNear(r.x + randInt(1, r.w - 2), r.y + randInt(1, r.h - 2));
      if (!farFromSpawn(sp.x, sp.y)) continue;
      enemies.push({ x: sp.x, y: sp.y, type: pickEnemyType(floor), miniboss: false });
      placed++;
    }
    if (minibossFloor && !minibossPlaced && r === stairsRoom) {
      const c = roomCenter(r);
      if (farFromSpawn(c.x, c.y)) { enemies.push({ x: c.x, y: c.y, type: pickEnemyType(floor), miniboss: true }); minibossPlaced = true; }
    }
  }
  if (minibossFloor && !minibossPlaced) {
    const sp = solidNear(stairs.x, stairs.y);
    enemies.push({ x: sp.x, y: sp.y, type: pickEnemyType(floor), miniboss: true });
  }

  // Every floor: an ELITE guards the STAIRS (the actual far descend tile, which
  // is guaranteed away from spawn, not a room center that can collapse onto it).
  // It must die and 70% of the floor be culled before the way down unlocks.
  const es = solidNear(stairs.x + 1, stairs.y);
  enemies.push({ x: es.x, y: es.y, type: pickEnemyType(Math.min(10, floor + 1)), elite: true });

  // Environmental variety: scuff/scorch decals, rubble piles, and (floor 2+)
  // treacherous pit holes that drop you to the next floor.
  const scuffs = [];
  const rubble = [];
  const pits = [];
  const floorTiles = [];
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (grid[y][x] === FLOOR) floorTiles.push({ x, y });
    }
  }
  shuffle(floorTiles);
  const farFrom = (t, p, d) => !p || Math.hypot(t.x - p.x, t.y - p.y) > d;
  let idx = 0;
  const take = (count, minDist) => {
    const out = [];
    while (out.length < count && idx < floorTiles.length) {
      const t = floorTiles[idx++];
      if (farFrom(t, spawn, minDist) && farFrom(t, stairs, minDist)) out.push(t);
    }
    return out;
  };
  // (scuff/scorch decals removed — the black ovals read as random floor
  //  "shadows" not cast by anything. Floor variety comes from the texture,
  //  room rugs and props instead.)
  rubble.push(...take(8, 3));
  rubble.push(...courtyardExtraRubble);
  // (pit-fall traps removed — they yanked you to the next floor)

  // Decorative props that HUG the walls: themed clutter so rooms feel lived-in.
  // Only on FLOOR tiles bordering a WALL; kept off spawn/stairs/chests/doors and
  // spaced out so 1-wide corridors never get clogged. The renderer picks the
  // actual themed mesh from `roll`; here we just choose good wall-hugging slots.
  const props = [];
  const isBlockedProp = (x, y) =>
    (spawn && Math.abs(x - spawn.x) + Math.abs(y - spawn.y) < 2) ||
    (stairs && Math.abs(x - stairs.x) + Math.abs(y - stairs.y) < 2) ||
    chests.some((c) => c.x === x && c.y === y) ||
    doors.some((d) => d.x === x && d.y === y);
  const wallDirOf = (x, y) => {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (grid[y + dy]?.[x + dx] === WALL) return { dx, dy };
    return null;
  };
  // per-floor density within the act: floor 1 sparser, floor 10 denser
  const propCap = 12 + ((floor - 1) % 10);
  for (const t of floorTiles) {
    if (props.length >= propCap) break;
    if (isBlockedProp(t.x, t.y)) continue;
    if (props.some((p) => Math.abs(p.x - t.x) + Math.abs(p.y - t.y) < 2)) continue;
    const dir = wallDirOf(t.x, t.y);
    if (!dir) continue;
    props.push({ x: t.x, y: t.y, dx: dir.dx, dy: dir.dy, r: Math.random() * Math.PI * 2, roll: Math.random() });
  }

  // Height field: mostly flat (0), with a couple of seeded LOW plateaus/daises
  // (raised, under a chest so it reads as "a dais holds the prize") and an
  // occasional sunken patch elsewhere in the floor. Cosmetic-walkable only —
  // XZ collision/pathing above is untouched. Uses the same (already-seeded
  // per slot+floor via generateDungeonSeeded's Math.random swap) RNG as the
  // rest of this function, so a revisited floor's bumps land in the same
  // spots every time. Stored as a per-tile grid so heightAt() in game.js can
  // do a cheap nearest-tile (or bilinear) lookup.
  const heights = Array.from({ length: GRID }, () => new Array(GRID).fill(0));
  const daisTiles = [], sunkTiles = [];
  const stampPatch = (cx, cy, h, out) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx, y = cy + dy;
        if (grid[y]?.[x] === FLOOR && heights[y][x] === 0) { heights[y][x] = h; out.push({ x, y, h }); }
      }
    }
  };
  if (chests.length) {
    const c = chests[0];
    stampPatch(c.x, c.y, rand(DAIS_MIN, DAIS_MAX), daisTiles);
  }
  if (rand(0, 1) < 0.6) {
    const candidates = floorTiles.filter((t) =>
      farFrom(t, spawn, 6) && farFrom(t, stairs, 6) && heights[t.y][t.x] === 0);
    if (candidates.length) {
      const p = candidates[randInt(0, candidates.length - 1)];
      stampPatch(p.x, p.y, rand(SUNK_MIN, SUNK_MAX), sunkTiles);
    }
  }

  // Floor events (TODO 1016) run LAST on a private RNG seeded from the finished
  // layout, so they never shift the seeded Math.random stream the rest of the
  // generator already consumed (existing floors keep their exact layout).
  const events = planFloorEvents({ grid, rooms, floor, spawn, stairs, doors, chests, torches, props,
    destructibleWalls, spawnRoom, stairsRoom, skip: [decor.hallRoom, decor.naveRoom, courtyardRoom] });

  return { grid, size: GRID, rooms, spawn, stairs, torches, chests, doors, enemies, boss: null, events,
    // JSON drops a Set, so guests rebuild destructibleWalls from this list
    destructibleList: [...destructibleWalls],
    scuffs, rubble, pits, props, chasmTiles, bridgeTiles, rubbleWalls, destructibleWalls,
    archetype, columns: decor.columns || [], pews: decor.pews || [], altar: decor.altar || null,
    naveRoom: decor.naveRoom || null, heights, daisTiles, sunkTiles };
}

// ---------------- Floor events (TODO 1016) ----------------
// Plain-data event records on dungeon.events (JSON-safe so the host's world
// broadcast carries them to guests). Runtime behaviour lives in floorEvents.js.
//   shrine {x,y}            secret {x,y = cracked wall, room, chest}
//   trap   {room, gates[], chest}   vault {x,y = door, room, chests[]}
// `s` is the shared state int (0 = fresh).
const EV_SIDES = [{ dx: 0, dy: -1 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }, { dx: 1, dy: 0 }];
const evOpen = (t) => t === FLOOR || t === BRIDGE || t === DOOR;

function eventRng(floor, spawn, stairs, rooms) {
  let h = Math.imul(floor + 1, 2654435761) ^ Math.imul(spawn.x * 64 + spawn.y + 1, 40503) ^ Math.imul(stairs.x * 64 + stairs.y + 7, 69069);
  for (const r of rooms) h = Math.imul(h ^ (r.x * 131 + r.y * 17 + r.w * 7 + r.h), 16777619);
  let s = h >>> 0;
  // mulberry32
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function evShuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Carve a closed annex (secret room / vault) behind a wall of `room`.
// depth runs away from the host room, width runs along its edge. Every cell of
// the footprint and a 1-tile ring around it must be VOID/WALL so the annex is
// sealed from everything except the single connecting cell W.
function carveAnnex(g, room, depth, width, rng, nearAny) {
  const { grid } = g;
  const dirs = evShuffle(EV_SIDES.slice(), rng);
  const half = (width - 1) / 2;
  for (const dir of dirs) {
    const edge = [];
    if (dir.dy === -1) for (let x = room.x + 1; x < room.x + room.w - 1; x++) edge.push({ x, y: room.y - 1 });
    else if (dir.dy === 1) for (let x = room.x + 1; x < room.x + room.w - 1; x++) edge.push({ x, y: room.y + room.h });
    else if (dir.dx === -1) for (let y = room.y + 1; y < room.y + room.h - 1; y++) edge.push({ x: room.x - 1, y });
    else for (let y = room.y + 1; y < room.y + room.h - 1; y++) edge.push({ x: room.x + room.w, y });
    evShuffle(edge, rng);
    const px = dir.dy !== 0 ? 1 : 0, py = dir.dx !== 0 ? 1 : 0;
    for (const W of edge) {
      if (grid[W.y][W.x] !== WALL) continue;
      const ix = W.x - dir.dx, iy = W.y - dir.dy;
      if (grid[iy][ix] !== FLOOR || nearAny(ix, iy)) continue;
      let ok = true;
      for (let k = 0; k <= depth + 1 && ok; k++) {
        for (let p = -(half + 1); p <= half + 1; p++) {
          const x = W.x + dir.dx * k + px * p, y = W.y + dir.dy * k + py * p;
          if (x < 2 || y < 2 || x > GRID - 3 || y > GRID - 3) { ok = false; break; }
          const t = grid[y][x];
          if (t !== VOID && t !== WALL) { ok = false; break; }
        }
      }
      if (!ok) continue;
      const cells = [];
      for (let k = 1; k <= depth; k++) {
        for (let p = -half; p <= half; p++) {
          const x = W.x + dir.dx * k + px * p, y = W.y + dir.dy * k + py * p;
          grid[y][x] = FLOOR;
          cells.push({ x, y });
        }
      }
      addWalls(grid); // wall in the new room (and nothing else: all other VOID is already walled)
      const room2 = { x: Math.min(...cells.map((c) => c.x)), y: Math.min(...cells.map((c) => c.y)) };
      room2.w = Math.max(...cells.map((c) => c.x)) - room2.x + 1;
      room2.h = Math.max(...cells.map((c) => c.y)) - room2.y + 1;
      return { W, dir, px, py, room: room2 };
    }
  }
  return null;
}

function planFloorEvents(g) {
  const { grid, rooms, floor, spawn, stairs, chests, torches, props, doors } = g;
  const rng = eventRng(floor, spawn, stairs, rooms);
  const roll = rng();
  const want = roll < 0.25 ? 0 : roll < 0.7 ? 1 : 2;
  const events = [];
  if (!want) return events;

  const used = new Set();
  const cleanRoom = (r) => {
    if (r === g.spawnRoom || r === g.stairsRoom || g.skip.includes(r) || used.has(r) || r.w < 5 || r.h < 5) return false;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (grid[y][x] !== FLOOR) return false;
    return !(stairs.x >= r.x && stairs.x < r.x + r.w && stairs.y >= r.y && stairs.y < r.y + r.h);
  };
  const nearAny = (x, y) =>
    chests.some((c) => Math.abs(c.x - x) + Math.abs(c.y - y) < 3) ||
    doors.some((d) => Math.abs(d.x - x) + Math.abs(d.y - y) < 2) ||
    Math.hypot(x - spawn.x, y - spawn.y) < 3 || Math.hypot(x - stairs.x, y - stairs.y) < 3;
  // a free FLOOR tile near a room's centre, clear of other chests
  const spot = (r) => {
    const c = roomCenter(r);
    for (let rad = 0; rad <= 2; rad++) for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      const x = c.x + dx, y = c.y + dy;
      if (grid[y]?.[x] === FLOOR && !chests.some((q) => Math.abs(q.x - x) + Math.abs(q.y - y) < 2)) return { x, y };
    }
    return null;
  };
  const claim = (r) => { used.add(r); };
  const clearPropsNear = (x, y) => {
    for (let i = props.length - 1; i >= 0; i--) if (Math.abs(props[i].x - x) + Math.abs(props[i].y - y) < 3) props.splice(i, 1);
    for (let i = torches.length - 1; i >= 0; i--) if (Math.abs(torches[i].x - x) + Math.abs(torches[i].y - y) < 2) torches.splice(i, 1);
  };
  const pickRoom = () => {
    const c = evShuffle(rooms.filter(cleanRoom), rng);
    return c[0] || null;
  };

  const types = evShuffle(['shrine', 'secret', 'trap', 'vault'], rng);
  for (const type of types) {
    if (events.length >= want) break;
    const r = pickRoom();
    if (!r) break;
    if (type === 'shrine') {
      const t = spot(r);
      if (!t) continue;
      claim(r);
      clearPropsNear(t.x, t.y);
      events.push({ type, x: t.x, y: t.y, s: 0 });
    } else if (type === 'secret' || type === 'vault') {
      const secret = type === 'secret';
      const a = carveAnnex(g, r, 3, secret ? 3 : 5, rng, nearAny);
      if (!a) continue;
      claim(r);
      const { W, dir, px, py } = a;
      clearPropsNear(W.x - dir.dx, W.y - dir.dy);
      const cell = (k, p) => ({ x: W.x + dir.dx * k + px * p, y: W.y + dir.dy * k + py * p });
      if (secret) {
        g.destructibleWalls.add(`${W.x},${W.y}`);
        events.push({ type, x: W.x, y: W.y, room: a.room, chest: cell(2, 0), s: 0 });
      } else {
        grid[W.y][W.x] = DOOR;
        events.push({ type, x: W.x, y: W.y, v: dir.dy !== 0, room: a.room, chests: [cell(2, -1), cell(2, 1)], s: 0 });
      }
    } else { // trap
      const gates = [];
      const add = (x, y, v) => { if (evOpen(grid[y]?.[x])) gates.push({ x, y, v }); };
      for (let x = r.x; x < r.x + r.w; x++) { add(x, r.y - 1, true); add(x, r.y + r.h, true); }
      for (let y = r.y; y < r.y + r.h; y++) { add(r.x - 1, y, false); add(r.x + r.w, y, false); }
      if (gates.length < 1 || gates.length > 4) continue;
      const t = spot(r);
      if (!t) continue;
      claim(r);
      for (const gt of gates) {
        grid[gt.y][gt.x] = DOOR; // closed unless game.openedDoors lists it (floorEvents opens it)
        const di = doors.findIndex((d) => d.x === gt.x && d.y === gt.y);
        if (di >= 0) doors.splice(di, 1); // floorEvents owns this door now
      }
      events.push({ type, room: { x: r.x, y: r.y, w: r.w, h: r.h }, gates, chest: t, s: 0 });
    }
  }
  return events;
}

// ---------------- Architecture archetypes ----------------

// The familiar room-scatter maze: small-to-medium rooms placed without
// overlap, connected by corridors afterward.
function generateStandardRooms(grid, rooms) {
  const roomCount = randInt(8, 14);
  let attempts = 0;
  while (rooms.length < roomCount && attempts < 300) {
    attempts++;
    const w = randInt(5, 9), h = randInt(5, 9);
    const room = { x: randInt(2, GRID - w - 3), y: randInt(2, GRID - h - 3), w, h };
    if (rooms.some((r) => roomsOverlap(room, r))) continue;
    rooms.push(room);
  }
  for (const r of rooms) {
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++)
        grid[y][x] = FLOOR;
  }
}

// A large open hall (most of the grid) plus a few small alcove rooms so
// spawn/stairs/chests still have distinct anchor points, with freestanding
// columns scattered through the open floor for "sparse interior walls."
// Columns are just isolated WALL tiles — they render for free through the
// normal wall InstancedMesh and already block/path correctly.
function generateCavernRooms(grid, rooms, decor) {
  const hall = {
    x: 4 + randInt(0, 2), y: 4 + randInt(0, 2),
    w: GRID - 12 - randInt(0, 4), h: GRID - 12 - randInt(0, 4),
  };
  rooms.push(hall);
  const alcoveCount = randInt(2, 3);
  let attempts = 0;
  while (rooms.length < 1 + alcoveCount && attempts < 200) {
    attempts++;
    const w = randInt(5, 8), h = randInt(5, 8);
    const room = { x: randInt(2, GRID - w - 3), y: randInt(2, GRID - h - 3), w, h };
    if (rooms.some((r) => roomsOverlap(room, r))) continue;
    rooms.push(room);
  }
  for (const r of rooms) {
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++)
        grid[y][x] = FLOOR;
  }
  const columns = [];
  const columnTarget = Math.floor((hall.w * hall.h) / 30);
  let cAttempts = 0;
  while (columns.length < columnTarget && cAttempts < columnTarget * 10) {
    cAttempts++;
    const cx = hall.x + 3 + randInt(0, hall.w - 7);
    const cy = hall.y + 3 + randInt(0, hall.h - 7);
    if (grid[cy]?.[cx] !== FLOOR) continue;
    if (columns.some((c) => Math.abs(c.x - cx) + Math.abs(c.y - cy) < 4)) continue;
    grid[cy][cx] = WALL;
    columns.push({ x: cx, y: cy });
  }
  decor.columns = columns;
  decor.hallRoom = hall;
}

// A gothic cathedral: one long nave room with a colonnade down each side
// (gaps let you cross into the "aisle"), breakable pew benches down the
// centre, and an altar at the north end. A couple of smaller rooms elsewhere
// keep spawn/stairs distinct from the nave itself.
function generateCathedralRooms(grid, rooms, decor) {
  const naveW = randInt(9, 11), naveH = randInt(20, 26);
  const nave = {
    x: randInt(4, GRID - naveW - 4),
    y: randInt(3, GRID - naveH - 6),
    w: naveW, h: naveH,
  };
  rooms.push(nave);
  for (let y = nave.y; y < nave.y + nave.h; y++)
    for (let x = nave.x; x < nave.x + nave.w; x++)
      grid[y][x] = FLOOR;

  const extraCount = randInt(2, 3);
  let attempts = 0;
  while (rooms.length < 1 + extraCount && attempts < 200) {
    attempts++;
    const w = randInt(5, 8), h = randInt(5, 8);
    const room = { x: randInt(2, GRID - w - 3), y: randInt(2, GRID - h - 3), w, h };
    if (rooms.some((r) => roomsOverlap(room, r))) continue;
    rooms.push(room);
  }
  for (const r of rooms) {
    if (r === nave) continue;
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++)
        grid[y][x] = FLOOR;
  }

  // colonnades: a column two tiles in from each side wall, running the
  // nave's length with a gap every 4th tile to cross into the side aisle
  const columns = [];
  const inset = 2;
  for (let y = nave.y + 2; y < nave.y + nave.h - 2; y++) {
    if ((y - nave.y) % 4 === 0) continue;
    for (const cx of [nave.x + inset, nave.x + nave.w - 1 - inset]) {
      grid[y][cx] = WALL;
      columns.push({ x: cx, y });
    }
  }

  // pew rows down the centre aisle, breakable like barrels/crates
  const pews = [];
  for (let y = nave.y + 3; y < nave.y + nave.h - 6; y += 2) {
    for (const px of [nave.x + inset + 2, nave.x + nave.w - 1 - inset - 2]) {
      pews.push({ x: px, y, r: (px < nave.x + nave.w / 2) ? 0 : Math.PI });
    }
  }

  const altar = { x: nave.x + Math.floor(nave.w / 2), y: nave.y + 2 };

  decor.columns = columns;
  decor.pews = pews;
  decor.altar = altar;
  decor.naveRoom = nave;
}

function carveCorridor(grid, a, b, horizFirst, doorSpots) {
  const carve = (x, y) => {
    if (grid[y][x] === VOID) {
      grid[y][x] = FLOOR;
      doorSpots.push({ x, y });
    }
  };
  if (horizFirst) {
    for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) carve(x, a.y);
    for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) carve(b.x, y);
  } else {
    for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) carve(a.x, y);
    for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) carve(x, b.y);
  }
}

function addWalls(grid) {
  const n = grid.length;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (grid[y][x] !== VOID) continue;
      outer:
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ny = y + dy, nx = x + dx;
          if (ny < 0 || nx < 0 || ny >= n || nx >= n) continue;
          if (grid[ny][nx] === FLOOR) { grid[y][x] = WALL; break outer; }
        }
      }
    }
  }
}

// Corridor tiles flanked by walls on both sides (N/S or E/W) make good doors.
function pickDoors(grid, doorSpots, spawn, stairs) {
  const doors = [];
  const used = new Set();
  for (const s of doorSpots) {
    if (doors.length >= 5) break;
    const { x, y } = s;
    if (grid[y][x] !== FLOOR) continue;
    if (Math.hypot(x - spawn.x, y - spawn.y) < 4) continue;
    if (Math.hypot(x - stairs.x, y - stairs.y) < 4) continue;
    const key = `${x},${y}`;
    if (used.has(key)) continue;
    const nsWalls = grid[y - 1]?.[x] === WALL && grid[y + 1]?.[x] === WALL;
    const ewWalls = grid[y]?.[x - 1] === WALL && grid[y]?.[x + 1] === WALL;
    if ((nsWalls || ewWalls) && Math.random() < 0.35) {
      // avoid adjacent doors
      let nearDoor = false;
      for (const d of doors) if (Math.abs(d.x - x) + Math.abs(d.y - y) < 3) nearDoor = true;
      if (nearDoor) continue;
      doors.push({ x, y, vertical: nsWalls });
      used.add(key);
    }
  }
  return doors;
}

function placeTorches(grid) {
  const torches = [];
  const n = grid.length;
  for (let y = 1; y < n - 1; y++) {
    for (let x = 1; x < n - 1; x++) {
      if (grid[y][x] !== WALL) continue;
      // faces floor?
      const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
      for (const [dx, dy] of dirs) {
        if (grid[y + dy][x + dx] === FLOOR && Math.random() < 0.16) {
          // keep spacing (denser than before so corridors aren't pitch black)
          if (!torches.some((t) => Math.abs(t.x - x) + Math.abs(t.y - y) < 4)) {
            torches.push({ x, y, fx: x + dx * 0.6, fy: y + dy * 0.6 });
          }
          break;
        }
      }
    }
  }
  return torches;
}

export function pickEnemyType(floor) {
  // Weighted pools shift with depth within act 1, then all types roam.
  const af = floor > 10 ? 10 : floor;
  const pools = [
    { type: 'skeleton', w: 4 },
    { type: 'spider', w: af >= 2 ? 3 : 0 },
    { type: 'imp', w: af >= 3 ? 3 : 0 },
    { type: 'golem', w: af >= 5 ? 2 : 0 },
    { type: 'ghost', w: floor >= 25 ? 3 : 0 }, // wraiths haunt the deeper acts
    { type: 'ghoul', w: floor >= 12 ? 3 : 0 }, // ghouls prowl from act 2 on
    { type: 'witch', w: floor >= 15 ? 2 : 0 },
    { type: 'warlock', w: floor >= 22 ? 2 : 0 },
    { type: 'demon', w: floor >= 30 ? 2 : 0 },
  ];
  const total = pools.reduce((s, p) => s + p.w, 0);
  let roll = Math.random() * total;
  for (const p of pools) {
    roll -= p.w;
    if (roll <= 0) return p.type;
  }
  return 'skeleton';
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

// Embervale: the safe hometown hub. No enemies — vendors, a healer's fountain
// feel, and the dungeon portal.
export function generateTown() {
  // Deterministic cosmetic randomness: every player's Embervale is identical,
  // so heroes standing in town see each other in the same place.
  let seed = 0x1234abcd;
  const srand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const n = 28;
  const grid = Array.from({ length: n }, () => new Array(n).fill(VOID));
  // village green with rounded corners
  for (let y = 2; y < n - 2; y++) {
    for (let x = 2; x < n - 2; x++) {
      const dx = Math.min(x - 2, n - 3 - x);
      const dy = Math.min(y - 2, n - 3 - y);
      if (dx + dy >= 2) grid[y][x] = FLOOR;
    }
  }
  addWalls(grid);

  const spawn = { x: 14, y: 21 };
  const portal = { x: 14, y: 5 };
  const vendors = [
    { type: 'potions', name: 'Maribel the Alchemist', x: 8, y: 11 },
    { type: 'gear', name: 'Torvald the Smith', x: 20, y: 11 },
    { type: 'mystery', name: 'Zoltan the Mysterious', x: 20, y: 17 },
  ];

  // cobbled market square + a lane running spawn -> portal
  const cobbles = [];
  for (let y = 9; y <= 19; y++)
    for (let x = 11; x <= 17; x++) cobbles.push({ x, y });
  for (let y = 5; y <= 21; y++) { cobbles.push({ x: 13, y }, { x: 14, y }, { x: 15, y }); }

  // tavern "The Sleeping Golem": 7x5 footprint, west side; tiles solid.
  // Enlarged from 5x4 (Obsidian 715): the exterior must read as the same
  // building as the 16x12-tile interior - one story, same 4:3 perimeter
  // shape, as large as the west plot allows without eating the well (10,14),
  // the tree at (3,19) or the plaza cobbles (x>=11).
  const tavern = { x: 3, y: 14, w: 7, h: 5 };
  for (let y = tavern.y; y < tavern.y + tavern.h; y++)
    for (let x = tavern.x; x < tavern.x + tavern.w; x++)
      grid[y][x] = WALL;

  // trees ring the green (solid), never on cobbles or near features
  const trees = [];
  const treeSpots = [
    [4, 4], [7, 3], [11, 3], [18, 3], [22, 4], [24, 7], [24, 12], [24, 20],
    [21, 23], [16, 24], [10, 24], [6, 23], [3, 19], [3, 10], [3, 7], [18, 21],
  ];
  for (const [x, y] of treeSpots) {
    if (grid[y]?.[x] === FLOOR) {
      grid[y][x] = WALL;
      trees.push({ x, y, s: 0.8 + srand() * 0.5, kind: srand() < 0.3 ? 'pine' : 'oak' });
    }
  }

  // bushes + flowerbeds (walk-through decor)
  const plants = [];
  const plantSpots = [
    [6, 8], [9, 6], [17, 6], [21, 8], [22, 15], [19, 20], [11, 21], [7, 19],
    [5, 12], [16, 8], [12, 7], [23, 10], [9, 17], [17, 19],
  ];
  for (const [x, y] of plantSpots) {
    if (grid[y]?.[x] === FLOOR) {
      plants.push({ x, y, kind: srand() < 0.5 ? 'bush' : 'flowers' });
    }
  }

  const well = { x: 10, y: 14 };
  // solid props: you can't walk through the well, the stalls, or their keepers
  grid[well.y][well.x] = WALL;
  for (const v of vendors) grid[v.y][v.x] = WALL;

  // extra decor: notice board, crates/sacks, cart, hedges (kept off cobbles/lane/vendor/tavern/well tiles)
  const noticeBoard = { x: 9, y: 9 };
  if (grid[noticeBoard.y]?.[noticeBoard.x] === FLOOR) grid[noticeBoard.y][noticeBoard.x] = WALL;

  const crates = [];
  const crateSpots = [[7, 10], [21, 9], [22, 17], [22, 19], [9, 20]];
  // small clutter (crates, sacks, cart) stays walkable — brushing past a sack
  // shouldn't stop a hero; only substantial objects block movement
  for (const [x, y] of crateSpots) {
    if (grid[y]?.[x] === FLOOR) {
      crates.push({ x, y, kind: srand() < 0.5 ? 'crate' : 'sack', r: srand() * Math.PI * 2 });
    }
  }

  const cartSpots = [[9, 18], [22, 21]];
  let cart = null;
  for (const [x, y] of cartSpots) {
    if (grid[y]?.[x] === FLOOR) { cart = { x, y, r: srand() * Math.PI * 2 }; break; }
  }

  const hedges = [];
  const hedgeSpots = [
    [6, 6], [7, 6], [8, 6], [20, 6], [21, 6], [22, 6],
    [6, 21], [7, 21], [8, 21], [19, 22], [20, 22], [21, 22],
  ];
  for (const [x, y] of hedgeSpots) {
    if (grid[y]?.[x] === FLOOR) hedges.push({ x, y }); // shrubs: walk-through
  }

  const extraFlowerSpots = [[21, 11], [21, 13], [6, 9], [24, 16]];
  for (const [x, y] of extraFlowerSpots) {
    if (grid[y]?.[x] === FLOOR) plants.push({ x, y, kind: 'flowers' });
  }

  // lamp posts light the lane and square (reuse the torch light pool)
  const torches = [
    { x: 13, y: 8, fx: 12.6, fy: 8 }, { x: 15, y: 8, fx: 15.4, fy: 8 },
    { x: 13, y: 13, fx: 12.6, fy: 13 }, { x: 15, y: 13, fx: 15.4, fy: 13 },
    { x: 13, y: 18, fx: 12.6, fy: 18 }, { x: 15, y: 18, fx: 15.4, fy: 18 },
    { x: 8, y: 12, fx: 8, fy: 12.4 }, { x: 20, y: 12, fx: 20, fy: 12.4 },
  ];

  // Height field: the cobbled plaza/lane sits TOWN_PLAZA_HEIGHT above the
  // grass, exactly matching the flagstone box's rendered top surface in
  // meshbuilder.js's buildDungeonMeshes, so heightAt() in game.js can share
  // this one field with the dungeon path instead of a second code path.
  const heights = Array.from({ length: n }, () => new Array(n).fill(0));
  for (const c of cobbles) if (heights[c.y]?.[c.x] !== undefined) heights[c.y][c.x] = TOWN_PLAZA_HEIGHT;

  return {
    grid, size: n, rooms: [], spawn, stairs: null,
    torches, chests: [], doors: [], enemies: [],
    boss: null, town: true, portal, vendors,
    cobbles, tavern, trees, plants, well,
    noticeBoard, crates, cart, hedges, heights,
  };
}

// Floor 10: hand-shaped arena — entry corridor into a large octagonal hall.
function generateBossFloor(floor) {
  const n = 40;
  const grid = Array.from({ length: n }, () => new Array(n).fill(VOID));
  const cx = 20, cy = 16, radius = 11;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < radius) grid[y][x] = FLOOR;
    }
  }
  // Entry corridor from the south.
  for (let y = cy + radius - 1; y < n - 3; y++) {
    grid[y][cx - 1] = FLOOR; grid[y][cx] = FLOOR; grid[y][cx + 1] = FLOOR;
  }
  // Small antechamber at the bottom.
  for (let y = n - 7; y < n - 2; y++)
    for (let x = cx - 3; x <= cx + 3; x++)
      grid[y][x] = FLOOR;

  addWalls(grid);

  const spawn = { x: cx, y: n - 4 };
  const torches = placeTorchesArena(grid, cx, cy, radius);
  return {
    grid, size: n, rooms: [],
    spawn,
    stairs: null, // no way down — this is the end
    torches, chests: [{ x: cx - 5, y: cy - 5 }], doors: [],
    enemies: [],
    boss: { x: cx, y: cy - 3 },
  };
}

function placeTorchesArena(grid, cx, cy, radius) {
  const torches = [];
  for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4) {
    const x = Math.round(cx + Math.cos(angle) * (radius + 0.5));
    const y = Math.round(cy + Math.sin(angle) * (radius + 0.5));
    if (grid[y]?.[x] === WALL) {
      torches.push({ x, y, fx: cx + Math.cos(angle) * (radius - 0.8), fy: cy + Math.sin(angle) * (radius - 0.8) });
    }
  }
  return torches;
}
