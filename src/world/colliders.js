// Solid props that stand off the tile grid (lamp posts, the market cart,
// hedges, braziers, sarcophagi, tavern furniture, and barrels, crates and pews
// until they are smashed). The grid only knows whole tiles, so
// anything placed inside a FLOOR tile needs its own footprint or heroes,
// enemies and co-op partners walk straight through it.
//
// A collider is an oriented box on the ground plane: centre (x, z), half
// extents (hx, hz) in the prop's own frame, and the cos/sin of its yaw.
// game.isWalkable tests a mover's square footprint against every collider of
// the current scene; scenes carry a few dozen at most, so a flat list is
// cheaper than any index.
import * as THREE from 'three';

export function boxCollider(x, z, hx, hz, yaw = 0) {
  return { x, z, hx, hz, c: Math.cos(yaw), s: Math.sin(yaw) };
}

const _bb = new THREE.Box3();

// Footprint of a placed prop: its local bounding box with yaw and position
// zeroed, shrunk a little so the edge hugs the visible body, then placed back
// at the prop's position and yaw. Works for groups and async-swapped models.
export function colliderFromObject(obj, shrink = 0.04) {
  const px = obj.position.x, py = obj.position.y, pz = obj.position.z, yaw = obj.rotation.y;
  obj.position.set(0, py, 0);
  obj.rotation.y = 0;
  obj.updateMatrixWorld(true);
  _bb.setFromObject(obj);
  obj.position.set(px, py, pz);
  obj.rotation.y = yaw;
  obj.updateMatrixWorld(true);
  if (_bb.isEmpty()) return null;
  const cx = (_bb.min.x + _bb.max.x) / 2, cz = (_bb.min.z + _bb.max.z) / 2;
  const hx = Math.max(0.05, (_bb.max.x - _bb.min.x) / 2 - shrink);
  const hz = Math.max(0.05, (_bb.max.z - _bb.min.z) / 2 - shrink);
  // the box centre may sit off the pivot; rotate that offset into the world
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: px + cx * c + cz * s, z: pz - cx * s + cz * c, hx, hz, c, s };
}

// True when a square footprint of half-size r centred at (x, z) overlaps any
// collider. The point is taken into each box's own frame (inverse yaw).
export function blockedBy(cs, x, z, r) {
  for (let i = 0; i < cs.length; i++) {
    const k = cs[i];
    const dx = x - k.x, dz = z - k.z;
    const lx = dx * k.c - dz * k.s;
    const lz = dx * k.s + dz * k.c;
    if ((lx < 0 ? -lx : lx) < k.hx + r && (lz < 0 ? -lz : lz) < k.hz + r) return true;
  }
  return false;
}
