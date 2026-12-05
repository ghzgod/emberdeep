import * as THREE from 'three';

// Pooled particle effects. burst(), gore() and breath() write into two
// preallocated ring-buffer InstancedMeshes (one lit-free shard pool, one
// additive spike pool for fire breath), so particle spam costs at most two
// draw calls total and allocates nothing per call. Fade-out is a per-particle
// scale-down over the last half of life (a shared material has no
// per-instance opacity). Rings are rare and keep their own meshes, which are
// now fully disposed on expiry. Every long-lived GPU resource is flagged
// userData.shared so floor teardown leaves it alone.
const SHARD_GEO = new THREE.OctahedronGeometry(0.5, 0);
const SPIKE_GEO = new THREE.TetrahedronGeometry(0.4, 0);
const RING_GEO = new THREE.TorusGeometry(1, 0.09, 4, 12); // low-poly facets, not a smooth torus
SHARD_GEO.userData.shared = true;
SPIKE_GEO.userData.shared = true;
RING_GEO.userData.shared = true;

// Baked per-face shading (unlit material has no lighting): upward faces
// brighter, downward faces darker, so the shards keep a faceted look.
function bakeFaceShade(geo) {
  const n = geo.attributes.normal;
  const col = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const b = 0.72 + 0.28 * (n.getY(i) * 0.5 + 0.5);
    col[i * 3] = b; col[i * 3 + 1] = b; col[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
}
bakeFaceShade(SHARD_GEO);
bakeFaceShade(SPIKE_GEO);

const _dummy = new THREE.Object3D();
const _col = new THREE.Color();
const _c2 = new THREE.Color();
const HOT = new THREE.Color(0xfff2a8);
const MID = new THREE.Color(0xff9a2a);
const COOL = new THREE.Color(0xff3a1a);
const NO_FLOOR = -1e9;
const FADE_START = 0.5; // fraction of life remaining at which scale-down begins

const SHARD_CAP = 2048;
const SPIKE_CAP = 512;

class Pool {
  constructor(scene, geo, material, cap) {
    this.cap = cap;
    this.head = 0;
    this.high = 0; // high-water mark, drives mesh.count
    this.live = 0;
    this.dirty = false;
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.rot = new Float32Array(cap * 3);
    this.rotSpeed = new Float32Array(cap * 3);
    this.age = new Float32Array(cap);
    this.life = new Float32Array(cap); // 0 = dead slot
    this.baseScale = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.floorY = new Float32Array(cap);
    material.userData.shared = true;
    const mesh = new THREE.InstancedMesh(geo, material, cap);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.userData.shared = true;
    mesh.renderOrder = 2;
    this.mesh = mesh;
    this.scene = scene;
    scene.add(mesh);
  }

  ensureInScene() {
    if (this.mesh.parent !== this.scene) this.scene.add(this.mesh);
  }

  writeMatrix(i, scale) {
    const k = i * 3;
    _dummy.position.set(this.pos[k], this.pos[k + 1], this.pos[k + 2]);
    _dummy.rotation.set(this.rot[k], this.rot[k + 1], this.rot[k + 2]);
    _dummy.scale.setScalar(scale);
    _dummy.updateMatrix();
    _dummy.matrix.toArray(this.mesh.instanceMatrix.array, i * 16);
  }

  zeroMatrix(i) {
    this.mesh.instanceMatrix.array.fill(0, i * 16, i * 16 + 16);
  }

  // Claims the next ring slot (overwriting the oldest when full) and fills it.
  // Velocity/rotSpeed are set by the caller via the returned slot index.
  alloc(x, y, z, life, scale, grav, floorY, col) {
    const i = this.head;
    this.head = (this.head + 1) % this.cap;
    if (this.head > this.high) this.high = this.head;
    if (i >= this.high) this.high = i + 1;
    if (this.life[i] <= 0) this.live++;
    const k = i * 3;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
    this.rot[k] = Math.random() * Math.PI;
    this.rot[k + 1] = Math.random() * Math.PI;
    this.rot[k + 2] = Math.random() * Math.PI;
    this.age[i] = 0;
    this.life[i] = life;
    this.baseScale[i] = scale;
    this.grav[i] = grav;
    this.floorY[i] = floorY;
    const ca = this.mesh.instanceColor.array;
    ca[k] = col.r; ca[k + 1] = col.g; ca[k + 2] = col.b;
    this.mesh.instanceColor.needsUpdate = true;
    this.writeMatrix(i, scale);
    this.mesh.count = this.high;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.dirty = true;
    return i;
  }

  update(dt) {
    if (this.live === 0) return;
    const pos = this.pos, vel = this.vel, rot = this.rot, rs = this.rotSpeed;
    for (let i = 0; i < this.high; i++) {
      const life = this.life[i];
      if (life <= 0) continue;
      const age = this.age[i] + dt;
      if (age >= life) {
        this.life[i] = 0;
        this.live--;
        this.zeroMatrix(i);
        continue;
      }
      this.age[i] = age;
      const k = i * 3;
      vel[k + 1] -= this.grav[i] * dt;
      pos[k] += vel[k] * dt;
      pos[k + 1] += vel[k + 1] * dt;
      pos[k + 2] += vel[k + 2] * dt;
      if (pos[k + 1] < this.floorY[i]) {
        // gore bits settle onto the floor instead of sinking through it
        pos[k + 1] = this.floorY[i];
        vel[k] = 0; vel[k + 1] = 0; vel[k + 2] = 0;
        rs[k] = 0; rs[k + 1] = 0; rs[k + 2] = 0;
      }
      const dtr = dt;
      rot[k] += rs[k] * dtr;
      rot[k + 1] += rs[k + 1] * dtr;
      rot[k + 2] += rs[k + 2] * dtr;
      const r = 1 - age / life;
      const f = r < FADE_START ? r / FADE_START : 1;
      this.writeMatrix(i, this.baseScale[i] * f);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
    this.live = 0;
    this.head = 0;
    this.high = 0;
    this.mesh.count = 0;
    this.mesh.instanceMatrix.array.fill(0);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export class ParticleSystem {
  constructor(scene) {
    this.scene = scene;
    this.rings = [];
    const shardMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
    this.shards = new Pool(scene, SHARD_GEO, shardMat, SHARD_CAP);
    const spikeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.spikes = new Pool(scene, SPIKE_GEO, spikeMat, SPIKE_CAP);
  }

  burst(x, y, z, count, color, opts) {
    const speed = opts?.speed ?? 3;
    const life = opts?.life ?? 0.6;
    const size = opts?.size ?? 0.14;
    const up = opts?.up ?? 0.8;
    const scale = size / 0.5; // SHARD_GEO's base radius is 0.5
    _col.set(color);
    const pool = this.shards;
    for (let n = 0; n < count; n++) {
      const i = pool.alloc(x, y, z, life, scale, 6, NO_FLOOR, _col);
      const k = i * 3;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const s = speed * (0.4 + Math.random() * 0.6);
      const sp = Math.sin(phi);
      pool.vel[k] = sp * Math.cos(theta) * s;
      pool.vel[k + 1] = Math.abs(Math.cos(phi)) * s * up;
      pool.vel[k + 2] = sp * Math.sin(theta) * s;
      pool.rotSpeed[k] = (Math.random() - 0.5) * 12;
      pool.rotSpeed[k + 1] = (Math.random() - 0.5) * 12;
      pool.rotSpeed[k + 2] = (Math.random() - 0.5) * 12;
    }
  }

  // Gore burst: blood spray + chunky tumbling gib bits that fall hard and
  // settle on the floor. Two colors: bright spray and darker chunks. The old
  // per-call emissive/emissiveIntensity options are accepted but unused (the
  // pooled material is unlit); the spray/chunk colors carry the look.
  gore(x, y, z, opts = {}) {
    const count = opts.count ?? 26;
    const speed = opts.speed ?? 5;
    const life = opts.life ?? 0.8;
    const up = opts.up ?? 1.0;
    _col.set(opts.spray ?? 0xd42020);
    _c2.set(opts.chunk ?? 0x8a1010);
    const pool = this.shards;
    for (let n = 0; n < count; n++) {
      const isChunk = Math.random() < 0.34;
      const sc = (isChunk ? 0.14 + Math.random() * 0.12 : 0.05 + Math.random() * 0.05) / 0.5;
      const i = pool.alloc(x, y, z, life, sc, 10, 0.04, isChunk ? _c2 : _col);
      const k = i * 3;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const s = speed * (0.35 + Math.random() * 0.7);
      const sp = Math.sin(phi);
      pool.vel[k] = sp * Math.cos(theta) * s;
      pool.vel[k + 1] = Math.abs(Math.cos(phi)) * s * up + 1.2; // pop up then arc down
      pool.vel[k + 2] = sp * Math.sin(theta) * s;
      pool.rotSpeed[k] = (Math.random() - 0.5) * 14;
      pool.rotSpeed[k + 1] = (Math.random() - 0.5) * 14;
      pool.rotSpeed[k + 2] = (Math.random() - 0.5) * 14;
    }
  }

  // Directional cone stream (the Dungeon Lord's fire breath): warm additive
  // spikes spawned along a forward-biased cone, no gravity.
  breath(x, y, z, dirX, dirZ, opts = {}) {
    const count = opts.count ?? 40;
    const range = opts.range ?? 8;
    const spread = opts.spread ?? 0.35; // radians half-angle of the cone
    const speed = opts.speed ?? 9;
    const life = opts.life ?? 0.55;
    const size = opts.size ?? 0.32;
    const dlen = Math.hypot(dirX, dirZ) || 1;
    dirX /= dlen; dirZ /= dlen;
    const scale = size / 0.4; // SPIKE_GEO's base radius is 0.4
    const pool = this.spikes;
    for (let n = 0; n < count; n++) {
      const t = Math.pow(Math.random(), 1.6);
      const dist = t * range * 0.3;
      const ang = (Math.random() - 0.5) * spread * 2;
      const cos = Math.cos(ang), sin = Math.sin(ang);
      const px = dirX * cos - dirZ * sin;
      const pz = dirX * sin + dirZ * cos;
      const col = Math.random() < 0.4 ? HOT : Math.random() < 0.7 ? MID : COOL;
      const i = pool.alloc(x + px * dist, y + (Math.random() - 0.3) * 0.3, z + pz * dist, life, scale, 0, NO_FLOOR, col);
      const k = i * 3;
      const s = speed * (0.6 + Math.random() * 0.7);
      pool.vel[k] = px * s;
      pool.vel[k + 1] = (Math.random() - 0.3) * 1.2;
      pool.vel[k + 2] = pz * s;
      pool.rotSpeed[k] = (Math.random() - 0.5) * 16;
      pool.rotSpeed[k + 1] = (Math.random() - 0.5) * 16;
      pool.rotSpeed[k + 2] = (Math.random() - 0.5) * 16;
    }
  }

  ring(x, y, z, radius, color) {
    const mat = new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 0.6, flatShading: true,
      transparent: true, opacity: 0.85, depthWrite: false,
    });
    const mesh = new THREE.Mesh(RING_GEO, mat);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.2);
    this.scene.add(mesh);

    // A handful of crystal spikes riding the ring's rim, so it reads as a
    // shattering crystalline shockwave rather than a plain faceted band.
    const spikeCount = 10;
    const spikeMat = new THREE.MeshStandardMaterial({
      color, emissive: color, emissiveIntensity: 0.9, flatShading: true,
      transparent: true, opacity: 0.9, depthWrite: false,
    });
    const spikes = new THREE.InstancedMesh(SPIKE_GEO, spikeMat, spikeCount);
    spikes.frustumCulled = false;
    for (let i = 0; i < spikeCount; i++) {
      const a = (i / spikeCount) * Math.PI * 2;
      _dummy.position.set(Math.cos(a), 0, Math.sin(a));
      _dummy.rotation.set(Math.random() * Math.PI, a, Math.random() * Math.PI);
      _dummy.scale.setScalar(0.3);
      _dummy.updateMatrix();
      spikes.setMatrixAt(i, _dummy.matrix);
    }
    spikes.instanceMatrix.needsUpdate = true;
    spikes.rotation.x = Math.PI / 2;
    spikes.position.set(x, y, z);
    spikes.scale.setScalar(0.2);
    this.scene.add(spikes);

    this.rings.push({ mesh, spikes, spikeCount, targetRadius: radius, life: 0.45, maxLife: 0.45 });
  }

  update(dt) {
    this.shards.ensureInScene();
    this.spikes.ensureInScene();
    this.shards.update(dt);
    this.spikes.update(dt);
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const t = 1 - r.life / r.maxLife;
      const scale = Math.max(0.01, r.targetRadius * t);
      r.mesh.scale.setScalar(scale);
      r.mesh.material.opacity = 0.85 * (1 - t);
      r.spikes.scale.setScalar(scale);
      r.spikes.material.opacity = 0.9 * (1 - t);
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        this.scene.remove(r.spikes);
        r.mesh.material.dispose();
        r.spikes.material.dispose();
        r.spikes.dispose();
        this.rings.splice(i, 1);
      }
    }
  }

  // Floor teardown: zero out live particles but keep the pooled meshes (and
  // their GPU buffers) alive in the scene.
  clear() {
    this.shards.clear();
    this.spikes.clear();
    this.shards.ensureInScene();
    this.spikes.ensureInScene();
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      this.scene.remove(r.spikes);
      r.mesh.material.dispose();
      r.spikes.material.dispose();
      r.spikes.dispose();
    }
    this.rings.length = 0;
  }
}
