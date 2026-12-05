// On-screen bedroom scene (1037): replaces the cut to black in _bedSex. She pulls
// you in, you kiss, you fall onto the bed, the camera drifts to the candle and
// the window, the lantern gutters and the room goes to moonlight (only light
// INTENSITIES change, never the light count, so no shader recompiles), then a
// short fade to morning with a rumpled blanket over both of you. Everything is
// clothed and non-graphic; the camera looks away at the intimate moment.
//
// Installed onto Game.prototype (installBedScene) so game.js only carries the
// one-line hooks: the per-frame call, the camera override, Escape-to-skip and
// the teardown abort.
import * as THREE from 'three';
import { roaster } from './ai/roaster.js';
import { audio } from './core/audio.js';
import * as L from './bedLines.js';

const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const lerp = (a, b, t) => a + (b - a) * t;
const angLerp = (a, b, t) => {
  const d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  return a + d * t;
};
const LEAN = THREE.MathUtils.degToRad(8);

// A slightly displaced, drooping sheet laid over two bodies from the chest down.
function makeBlanket(bedC, hex) {
  const W = 1.36, Ln = 1.35;
  const geo = new THREE.PlaneGeometry(W, Ln, 20, 18);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const u = z / (Ln / 2); // -1 at the feet, +1 at the chest edge
    const ridge = Math.exp(-((x - 0.34) ** 2) / 0.035) + Math.exp(-((x + 0.34) ** 2) / 0.035);
    let y = 0.075 * ridge * (0.7 + 0.3 * Math.cos(u * 2.2));
    y += 0.02 * Math.sin(x * 11 + z * 7) + 0.016 * Math.sin(x * 5.3 - z * 13 + 1.7) + 0.011 * Math.sin(z * 23 + x * 3);
    y += 0.035 * ease((u - 0.72) / 0.28);                 // folded-down chest edge
    y -= Math.max(0, Math.abs(x) - 0.52) * 1.7;           // drapes off the sides
    y -= Math.max(0, -u - 0.8) * 0.25;                    // foot end sags
    pos.setY(i, y);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: hex, roughness: 1, flatShading: true, side: THREE.DoubleSide });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(bedC.x, 0.84, bedC.z - 0.38);
  m.castShadow = false; m.receiveShadow = true;
  m.name = 'RumpledBlanket';
  return m;
}

const methods = {
  // ---- entry ---------------------------------------------------------------
  _bedSceneBusy() { return !!(this._bedScene && this._bedScene.phase !== 'post'); },

  _bedSceneStart(npc, bedC) {
    if (this._bedScene) return;
    const p = this.player;
    const adult = !!this.settings.adult18;
    const pm = this._flirtActive || (this.dungeonMeshes?.patronMeshes || []).find((x) => x.flirty) || { name: 'Rosalind', affinity: 5, flirty: true };
    const northBed = (bedC.headAngle || 0) < 0;
    const s = this._bedScene = {
      phase: 'pull', t: 0, tD: 0, npc, bedC, adult, pm, northBed,
      anchor: { x: bedC.x, z: bedC.z },
      timers: [], said: {}, lean: 0,
      fx: this.dungeonMeshes?.rosalindFx || null,
      lights: null, blanket: null, ov: null, skipBtn: null, black: null,
      stepT: 0, hStepT: 0,
    };
    this._sceneLock = true;
    // meeting point: she walks to you and stops 0.45 apart
    let ux = npc.mesh.position.x - p.pos.x, uz = npc.mesh.position.z - p.pos.z;
    const d = Math.hypot(ux, uz);
    if (d < 0.05) { ux = -1; uz = 0; } else { ux /= d; uz /= d; }
    s.u = { x: ux, z: uz };
    s.herTo = { x: p.pos.x + ux * 0.45, z: p.pos.z + uz * 0.45 };
    s.pHold = { x: p.pos.x, z: p.pos.z };
    // the scene owns the camera from the first frame: it eases from wherever the
    // follow camera is to a low side-on shot from the room side of the bed. The
    // old follow-camera push-in framed the pair against the void past the wall.
    const c0 = this.camera.position, lk0 = this._camLook;
    const mx = (p.pos.x + s.herTo.x) / 2, mz = (p.pos.z + s.herTo.z) / 2, dz0 = northBed ? 1 : -1;
    s.camFrom = { px: c0.x, py: c0.y, pz: c0.z, lx: lk0 ? lk0.x : p.pos.x, ly: lk0 ? lk0.y : 0.8, lz: lk0 ? lk0.z : p.pos.z };
    s.camKiss = { px: mx - 1.2, py: 1.8, pz: mz + dz0 * 3.7, lx: mx, ly: 0.95, lz: mz };
    this._bedCam = { ...s.camFrom };
    p.mesh.rotation.order = 'YXZ';
    npc.mesh.rotation.order = 'YXZ';
    this._bedSceneUi(s);
  },

  _bedSceneUi(s) {
    let ov = document.getElementById('bed-caption');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'bed-caption';
      ov.style.cssText = 'position:fixed;inset:0;z-index:9000;pointer-events:none;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding-bottom:13vh;color:#e8c8d2;font:italic 22px Georgia,serif;text-align:center;text-shadow:0 2px 10px #000,0 0 3px #000;transition:opacity 0.6s ease;';
      document.body.appendChild(ov);
    }
    ov.textContent = ''; ov.style.opacity = '1';
    s.ov = ov;
    let black = document.getElementById('bed-black');
    if (!black) {
      black = document.createElement('div');
      black.id = 'bed-black';
      black.style.cssText = 'position:fixed;inset:0;z-index:9500;background:#000;opacity:0;pointer-events:none;transition:opacity 0.6s ease;';
      document.body.appendChild(black);
    }
    black.style.opacity = '0';
    s.black = black;
    const btn = document.createElement('button');
    btn.id = 'bed-skip';
    btn.className = 'menu-btn';
    btn.textContent = 'Skip';
    btn.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:9800;pointer-events:auto;padding:8px 18px;opacity:0.85;';
    btn.onclick = () => this._bedSceneSkip();
    document.body.appendChild(btn);
    s.skipBtn = btn;
  },

  // Escape / the Skip button: jump straight to the morning beat. Returns true when
  // the key was consumed (so the caller does not also open the pause menu).
  _bedSceneSkip() {
    const s = this._bedScene;
    if (!s || s.phase === 'morning' || s.phase === 'post') return false;
    this._bedSceneMorning(s);
    return true;
  },

  _bedSceneTimer(s, ms, fn) {
    const id = setTimeout(() => { if (this._bedScene === s && this.inUpstairs) fn(); }, ms);
    s.timers.push(id);
    return id;
  },

  _bedSay(s, line, ms = 3000) {
    roaster.sayGated(this, 'Rosalind', this._useName(s.pm, line), this._flirtVoice(), s.anchor, { durationMs: ms, priority: true });
  },

  // ---- per-frame -----------------------------------------------------------
  _updateBedScene(dt) {
    const s = this._bedScene;
    if (!s) return;
    if (!this.inUpstairs || !s.npc?.mesh) { this._bedSceneAbort(); return; }
    const p = this.player, npc = s.npc, nm = npc.mesh;
    if (s.phase === 'post') {
      // the blanket and the held camera go when either of you gets up
      if (!this._lyingBed || !this._rosalindInBed) this._bedSceneAbort(true);
      return;
    }
    if (s.phase === 'morning') return;
    s.t += dt;
    const t = s.t;
    const k = 1 - Math.exp(-3 * dt);

    if (s.phase === 'pull' || s.phase === 'kiss') {
      // both stand still, pinned; she closes the gap
      p.pos.x = s.pHold.x; p.pos.z = s.pHold.z; p.scriptedSpeed = 0;
      p.pos.y = 0;
      const dx = s.herTo.x - nm.position.x, dz = s.herTo.z - nm.position.z, dd = Math.hypot(dx, dz);
      if (dd > 0.03) {
        const st = Math.min(dd, 2.2 * dt);
        nm.position.x += dx / dd * st; nm.position.z += dz / dd * st; nm.position.y = 0;
        nm.rotation.y = Math.atan2(dx, dz);
        npc.tick?.(dt, 2.2);
        s.hStepT -= dt; if (s.hStepT <= 0) { s.hStepT = 0.36; audio.play('footstep', { volume: 0.25 }); }
      } else {
        npc.tick?.(dt, 0);
        nm.rotation.y = Math.atan2(p.pos.x - nm.position.x, p.pos.z - nm.position.z);
      }
      p.aimAngle = Math.atan2(nm.position.z - p.pos.z, nm.position.x - p.pos.x); p.faceAimTimer = 0.2;
      npc.x = nm.position.x; npc.z = nm.position.z;
      // ease the owned camera into the side-on shot, then hold a slow push-in
      {
        const e = ease(clamp01(t / 1.8)), a = s.camFrom, b = s.camKiss, c = this._bedCam, zin = t > 1.8 ? Math.min(0.35, (t - 1.8) * 0.12) : 0;
        c.px = lerp(a.px, b.px, e); c.py = lerp(a.py, b.py, e); c.pz = lerp(a.pz, b.pz, e) - (s.northBed ? 1 : -1) * zin;
        c.lx = lerp(a.lx, b.lx, e); c.ly = lerp(a.ly, b.ly, e); c.lz = lerp(a.lz, b.lz, e);
      }
      if (t > 0.15 && !s.said.pull) {
        s.said.pull = 1;
        this._bedSay(s, this._pick(s.adult ? L.PULL_ADULT : L.PULL_CLEAN), 3000);
      }
      // the kiss: both lean in, hold, then it ends
      if (t > 2.3) {
        s.phase = 'kiss';
        const lean = LEAN * ease((t - 2.3) / 0.7) * (t > 4.6 ? 1 - ease((t - 4.6) / 0.4) : 1);
        s.lean = lean;
        p.mesh.rotation.x = lean; nm.rotation.x = lean;
        if (!s.said.kiss) {
          s.said.kiss = 1;
          audio.play('ui_open', { volume: 0.35 });
          this.ui.floaters?.spawn({ x: (p.pos.x + nm.position.x) / 2, y: 1.3, z: (p.pos.z + nm.position.z) / 2 }, '💕', 'crit');
        }
        if (t > 3.5 && !s.said.kiss2) {
          s.said.kiss2 = 1;
          this._bedSay(s, this._pick(L.SEX_KISS), 2400);
          this.ui.floaters?.spawn({ x: (p.pos.x + nm.position.x) / 2, y: 1.5, z: (p.pos.z + nm.position.z) / 2 }, '💋', 'crit');
        }
      }
      if (t > 4.9) this._bedSceneBeginFall(s);
      return;
    }

    if (s.phase === 'fall') {
      const e = clamp01((t - s.fallT0) / 1.6), ee = ease(e);
      const arc = Math.sin(Math.PI * ee) * 0.14;
      const b = s.bedC;
      const pz = b.z + (s.northBed ? 0.85 : -0.85), py = s.northBed ? 0 : Math.PI;
      s.poseTo.p = { x: b.x + 0.34, y: 0.58, z: pz, ry: py };
      for (const [who, mesh, fr, to] of [['p', p.mesh, s.poseFrom.p, s.poseTo.p], ['n', nm, s.poseFrom.n, s.poseTo.n]]) {
        mesh.position.set(lerp(fr.x, to.x, ee), lerp(fr.y, to.y, ee) + arc, lerp(fr.z, to.z, ee));
        mesh.rotation.y = angLerp(fr.ry, to.ry, ee);
        mesh.rotation.x = lerp(fr.rx, -Math.PI / 2, ee);
        if (who === 'p') { p.pos.x = mesh.position.x; p.pos.z = mesh.position.z; p.scriptedSpeed = 0; }
      }
      for (const o of this._lyWeaponHidden || []) o.visible = false;
      npc.tick?.(dt, 0);
      if (e >= 1) this._bedSceneBeginDark(s);
      return;
    }

    if (s.phase === 'dark') {
      s.tD += dt;
      this._bedSceneDark(s, dt);
    }
  },

  _bedSceneBeginFall(s) {
    if (s.phase === 'fall') return;
    const p = this.player, nm = s.npc.mesh;
    s.phase = 'fall'; s.fallT0 = s.t;
    s.poseFrom = {
      p: { x: p.mesh.position.x, y: p.mesh.position.y, z: p.mesh.position.z, ry: p.mesh.rotation.y, rx: p.mesh.rotation.x },
      n: { x: nm.position.x, y: nm.position.y, z: nm.position.z, ry: nm.rotation.y, rx: nm.rotation.x },
    };
    const b = s.bedC;
    s.poseTo = { n: { x: b.x - 0.34, y: 0.58, z: b.z - 0.85, ry: Math.PI }, p: null };
    nm.traverse((o) => { if (o.name === 'BlobShadow') o.visible = false; });
    // hide held gear and worn armour exactly as the bed pin does
    if (!this._lyWeaponHidden) {
      this._lyWeaponHidden = [];
      p.mesh.traverse((o) => {
        if (o.isMesh && /sword|mace|axe|bow|crossbow|wand|staff|hammer|dagger|blade|weapon|shield|spear|helmet|hat|hood|cape|cloak|pauldron|shoulder|bracer|belt|scabbard|quiver|boot|shoe|greave|foot|blobshadow/i.test(o.name || '') && o.visible) {
          this._lyWeaponHidden.push(o);
        }
      });
    }
    audio.play('ui_click', { volume: 0.3 });
  },

  // Put both of you flat on the bed (also what Skip lands on).
  _bedSceneSnapLie(s) {
    const p = this.player;
    p.mesh.rotation.x = 0; s.npc.mesh.rotation.x = 0;
    const ph = s.phase; // BeginFall only hides the gear here: it must not restart the fall (Skip lands on morning)
    if (!this._lyWeaponHidden) this._bedSceneBeginFall(s);
    s.phase = ph;
    this._bedLieTogether(s.npc, s.bedC); // sets her pose and this._lyingBed
    this._lyingBed._scene = true;
    p.pos.x = this._lyingBed.x; p.pos.z = this._lyingBed.z; p.pos.y = 0;
    p.scriptedSpeed = 0;
  },

  _bedSceneBeginDark(s) {
    this._bedSceneSnapLie(s);
    s.phase = 'dark'; s.tD = 0;
    // camera detaches from the player and dollies to the candle and the window
    const c = this._bedCam || this.camera.position, lk = this._bedCam ? { x: c.lx, y: c.ly, z: c.lz } : (this._camLook || new THREE.Vector3(this._lyingBed.x, 0.6, this._lyingBed.z));
    s.camFrom = { px: c.px ?? c.x, py: c.py ?? c.y, pz: c.pz ?? c.z, lx: lk.x, ly: lk.y, lz: lk.z };
    const fx = s.fx, st = fx?.stand || { x: s.bedC.x + 1.35, z: s.bedC.z + 0.9 };
    const w = fx?.window || { x: st.x + 1.2, y: 1.55, z: st.z + 0.6 };
    const dirZ = s.northBed ? 1 : -1; // the camera stays on the room side of the wall
    s.camTo = { px: st.x - 1.5, py: 1.3, pz: st.z + dirZ * 3.9, lx: (st.x + w.x) / 2, ly: 1.05, lz: (st.z * 0.6 + w.z * 0.4) };
    this._bedCam = { ...s.camFrom };
    // collect every light once: intensities only ever change in place
    const lights = [];
    this.scene.traverse((o) => {
      if (!o.isLight) return;
      lights.push({ l: o, base: o.intensity, col: o.color.clone(), gcol: o.groundColor ? o.groundColor.clone() : null, torch: (this.torchLights || []).includes(o) });
    });
    s.lights = lights;
    s.flames = [fx?.lantern?.flame, ...(fx?.flames || [])].filter(Boolean).map((m) => ({ m, sc: m.scale.clone() }));
    s.lanternLight = fx?.lantern?.light || null;
    // the scene's own ambience clips, but no black overlay: dimming does the work
    if (s.adult) {
      this._playFadeAudio(s.ov, () => this._bedSceneMorning(s), true);
    } else {
      s.cleanDur = 10;
    }
  },

  _bedSceneDark(s, dt) {
    const tD = s.tD;
    // camera dolly over ~4 s
    const e = ease(tD / 4);
    const a = s.camFrom, b = s.camTo, c = this._bedCam;
    const drift = Math.sin(tD * 0.5) * 0.04;
    c.px = lerp(a.px, b.px, e) + drift; c.py = lerp(a.py, b.py, e); c.pz = lerp(a.pz, b.pz, e);
    c.lx = lerp(a.lx, b.lx, e); c.ly = lerp(a.ly, b.ly, e); c.lz = lerp(a.lz, b.lz, e);
    // the lantern gutters over ~3 s starting at 4 s: flicker harder, then out
    const u = clamp01((tD - 4) / 3);
    const nz = Math.abs(Math.sin(tD * 41) * Math.cos(tD * 17.3));
    const flick = u <= 0 ? 0.96 + 0.04 * Math.sin(tD * 9) : 0.3 + 0.7 * nz;
    const lanternF = (1 - u) * flick;
    // progressive dim of everything else toward blue moonlight
    const dim = ease(tD / 8);
    this._bedSceneApplyLights(s, dim, lanternF);
    for (const f of s.flames) {
      if (u >= 1) { f.m.visible = false; continue; }
      f.m.visible = true;
      const sc = Math.max(0.02, (1 - u) * (u > 0 ? 0.4 + 0.6 * nz : 1));
      f.m.scale.set(f.sc.x * sc, f.sc.y * sc, f.sc.z * sc);
    }
    if (tD > 4.2 && !s.said.cap) { s.said.cap = 1; s.ov.textContent = 'The lantern winks out...'; }
    if (s.cleanDur && tD > s.cleanDur && s.phase === 'dark') this._bedSceneMorning(s);
  },

  _bedSceneApplyLights(s, dim, lanternF) {
    if (!s.lights) return;
    for (const e of s.lights) {
      const l = e.l;
      if (l === s.lanternLight) { l.intensity = e.base * lanternF; continue; }
      if (l.isAmbientLight || l.isHemisphereLight) {
        const hemi = !!l.isHemisphereLight;
        const goal = hemi ? 0.5 : (l === this.ambient ? 0.16 : 0.22);
        l.intensity = lerp(e.base, goal, dim);
        l.color.lerpColors(e.col, new THREE.Color(hemi ? 0x4a62a8 : 0x33447a), dim);
        if (hemi && e.gcol) l.groundColor.lerpColors(e.gcol, new THREE.Color(0x0a1020), dim);
        continue;
      }
      const f = 1 - 0.97 * dim;
      l.intensity = e.torch ? l.intensity * f : e.base * f; // torch pool is rewritten each frame
    }
  },

  _bedSceneRestoreLights(s) {
    if (!s?.lights) return;
    for (const e of s.lights) {
      const l = e.l;
      if (e.torch) continue; // updateTorches rewrites these every frame
      l.intensity = e.base;
      l.color.copy(e.col);
      if (e.gcol && l.groundColor) l.groundColor.copy(e.gcol);
    }
    for (const f of s.flames || []) { f.m.visible = true; f.m.scale.copy(f.sc); }
    s.lights = null;
  },

  // ---- morning -------------------------------------------------------------
  _bedSceneMorning(s) {
    if (!s || this._bedScene !== s || s.phase === 'morning' || s.phase === 'post') return;
    const wasPre = s.phase !== 'dark';
    s.phase = 'morning';
    this._stopFadeAudio?.();
    for (const id of s.timers) clearTimeout(id);
    s.timers = [];
    s.skipBtn?.remove(); s.skipBtn = null;
    if (wasPre) this._bedSceneSnapLie(s);
    this._bedroomNoiseMade = true; // the patrons razz you when you come back down
    if (s.black) { s.black.style.transition = 'opacity 0.6s ease'; s.black.style.opacity = '1'; }
    if (s.ov) s.ov.style.opacity = '0';
    this._bedSceneTimer(s, 650, () => {
      const G = this.constructor;
      this.townClock = G.DAY_NIGHT_PERIOD * 0.72; // early dawn, as sleepUntilMorning does
      audio.rooster();
      this._bedSceneRestoreLights(s);
      if (s.fx?.window?.pane) s.fx.window.pane.material.color.setHex(0xffe0a0);
      // camera back on the bed, framing both of you under the blanket
      const b = s.bedC, dirZ = s.northBed ? 1 : -1;
      this._bedCam = { px: b.x + 2.3, py: 1.9, pz: b.z + dirZ * 3.0, lx: b.x - 0.05, ly: 0.7, lz: b.z - 0.2 };
      if (!s.blanket) {
        s.blanket = makeBlanket(b, 0xa8324f);
        s.blanket.position.z = b.z + (s.northBed ? 0.38 : -0.38);
        this.dungeonMeshes.group.add(s.blanket);
      }
      s.ov.textContent = '';
      if (s.black) s.black.style.opacity = '0';
    });
    this._bedSceneTimer(s, 1500, () => {
      s.phase = 'post';
      s.ov.style.opacity = '1';
      const bp = this.dungeonMeshes?.rosalindBedPos;
      roaster.sayGated(this, 'Rosalind', this._afterglow(), this._flirtVoice(), bp ? { x: bp.x - 0.7, z: bp.z } : s.anchor, { durationMs: 4200, priority: true });
      this._sleepInvited = true; // she asked you to stay, so the Sleep option unlocks
      this.ui.floaters?.spawn({ x: s.bedC.x, y: 1.3, z: s.bedC.z }, '💕', 'crit');
    });
    this._bedSceneTimer(s, 6200, () => {
      if (this._bedScene === s && this._lyingBed) this._bedroomChoiceMenu(s.npc, s.bedC);
    });
  },

  // Tear everything down: timers, DOM, audio, lights, blanket, camera. `soft`
  // = the scene finished normally and you stood up (keep the audio untouched).
  _bedSceneAbort(soft) {
    const s = this._bedScene;
    if (!s) { if (this._bedCam) this._bedCam = null; return; }
    this._bedScene = null;
    for (const id of s.timers) clearTimeout(id);
    if (!soft) this._stopFadeAudio?.();
    this._bedSceneRestoreLights(s);
    s.skipBtn?.remove();
    s.ov?.remove();
    s.black?.remove();
    if (s.blanket) {
      s.blanket.parent?.remove(s.blanket);
      s.blanket.geometry.dispose(); s.blanket.material.dispose();
    }
    if (s.fx?.window?.pane) s.fx.window.pane.material.color.setHex(0x6d86c8);
    this._bedCam = null;
    // the room scene lock was left on for the whole stay; drop it so the stuck
    // failsafe, door collision and camera auto-turn come back (1037)
    if (!this._followScene && !this._stairScene && !this._downStairScene) this._sceneLock = false;
    this._yawManualT = 0;
    this.camZoom = Math.max(this.camZoom || 1, 0.85);
    const p = this.player;
    if (!soft && this._lyingBed && p?.mesh) { // torn down mid-lie (left the floor): the bed pin is gone, so the gear and the tilt must be too
      this._lyingBed = null;
      p.mesh.rotation.order = 'XYZ'; p.mesh.rotation.x = 0;
      (this._lyWeaponHidden || []).forEach((o) => { o.visible = true; });
      this._lyWeaponHidden = null;
    }
    if (!this._lyingBed && p?.mesh) {
      p.mesh.rotation.order = 'XYZ'; p.mesh.rotation.x = 0;
      (this._lyWeaponHidden || []).forEach((o) => { o.visible = true; });
      this._lyWeaponHidden = null;
      p.pos.y = 0;
    }
    if (s.npc?.mesh && !this._rosalindInBed) s.npc.mesh.rotation.x = 0;
  },
};

export function installBedScene(Game) {
  Object.assign(Game.prototype, methods);
}
