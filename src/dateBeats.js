// Date beats with Rosalind (1036), offered as flirt-dialog choices once she is
// warming and you have had a drink with her:
//   rosalindDice(pm)    a best-of-three dice game, rolls shown as floaters
//   rosalindDate(k, pm) both stand and walk (two legs, sliding round furniture)
//                       to a spot: 'dance' and 'song' at the hearth, 'window'
//                       to look at the town lights
// Each ends by resuming the conversation with flirtChat. Which are offered
// depends on affinity, lines vary by affinity and by what the room remembers
// (_npcMemory), and no line repeats back to back. All clothed and light.
import { roaster } from './ai/roaster.js';
import { audio } from './core/audio.js';
import * as L from './bedLines.js';

const COOLDOWN_MS = 10 * 60 * 1000; // "once per evening"

const methods = {
  // The one-line hook in _currentChoices: pushes the two date choices.
  _dateChoices(pm, list) {
    if (!pm || (pm.affinity || 0) < 2 || !pm._hadDrink || !this.inTavern || this.inUpstairs) return;
    const now = performance.now();
    const a = pm.affinity || 0, ready = (k) => !pm._dateAt?.[k] || now - pm._dateAt[k] > COOLDOWN_MS;
    if (ready('song')) list.push({ tier: 2, label: '🎵 Ask her to sing by the fire', date: 'song' });
    if (a >= 4 && ready('window')) list.push({ tier: 2, label: '🌃 Walk to the window with her', date: 'window' });
    if (ready('dice')) list.push({ tier: 2, label: '🎲 Roll dice with her', date: 'dice' });
    if (a >= 5 && ready('dance')) list.push({ tier: 2, label: '💃 Ask her to dance', date: 'dance' });
  },

  // A line from `bank` that is not the one this bank gave last time, so a beat
  // repeated in one sitting never opens or closes the same way twice.
  _dateFresh(bank) {
    const last = (this._dateLast ||= new Map());
    let i = Math.floor(Math.random() * bank.length);
    if (bank.length > 1 && i === last.get(bank)) i = (i + 1) % bank.length;
    last.set(bank, i);
    return bank[i];
  },

  // What the room remembers of the two of you, as a one-off "remember when"
  // opener (half the time, and only when a matching fact is on file).
  _dateMemoryLine(kind) {
    const facts = (this._npcMemory?.().player || []).join(' | ');
    const bank = /toast/.test(facts) && kind === 'song' ? L.REMEMBER_TOAST
      : /upstairs/.test(facts) && kind === 'window' ? L.REMEMBER_UPSTAIRS
      : /danced/.test(facts) && kind === 'dance' ? L.REMEMBER_DANCE
      : /dice/.test(facts) && kind === 'dice' ? L.REMEMBER_DICE : null;
    return bank && Math.random() < 0.5 ? this._dateFresh(bank) : null;
  },

  _dateSay(pm, line, ms = 3200) {
    roaster.sayGated(this, pm.name || 'Rosalind', this._useName(pm, line), this._flirtVoice(), pm, { durationMs: ms, priority: true });
  },

  // ---- dice ----------------------------------------------------------------
  rosalindDice(pm) {
    this.ui.closeFlirt?.();
    if (this._diceScene || this._danceScene || !pm) return;
    this._npcWitness?.('rolled dice with Rosalind');
    (pm._dateAt ||= {}).dice = performance.now();
    const sc = this._diceScene = { pm, timers: [], me: 0, her: 0, round: 0 };
    const alive = () => this._diceScene === sc && this.inTavern && !this.inUpstairs;
    const T = (ms, fn) => { const id = setTimeout(() => { if (alive()) fn(); }, ms); sc.timers.push(id); };
    const adult = !!this.settings.adult18;
    const roll = () => [1 + Math.floor(Math.random() * 6), 1 + Math.floor(Math.random() * 6)];
    const at = (who) => (who === 'me' ? { x: this.player.pos.x, y: 0.4, z: this.player.pos.z } : { x: pm.mesh?.position.x ?? pm.x, y: 0.4, z: pm.mesh?.position.z ?? pm.z });
    const finale = () => {
      const herWon = sc.her > sc.me;
      if (sc.me === sc.her) {
        this._dateSay(pm, 'Still level? Gods. We will settle it another night.', 3000);
      } else if (herWon) {
        this._dateSay(pm, this._dateFresh(adult && Math.random() < 0.5 ? L.DICE_HER_MATCH_WIN_RUDE : L.DICE_HER_MATCH_WIN), 3600);
        this.ui.floaters?.spawn(at('her'), '🏆 Rosalind wins', 'crit');
      } else {
        this._dateSay(pm, this._dateFresh(adult && Math.random() < 0.5 ? L.DICE_HER_MATCH_LOSE_RUDE : L.DICE_HER_MATCH_LOSE), 3600);
        this.ui.floaters?.spawn(at('me'), `🏆 ${this._dateFresh(L.DICE_PLAYER_BRAG)}`, 'crit');
        pm.affinity = Math.min(8, (pm.affinity || 0) + 1);
        this.requestSave?.();
      }
      T(4800, () => {
        this._diceScene = null;
        for (const id of sc.timers) clearTimeout(id);
        this.flirtChat(pm);
      });
    };
    // one round: you roll, then she rolls, then she reacts; repeat until someone has two wins
    const round = () => {
      sc.round++;
      const mine = roll(), mySum = mine[0] + mine[1];
      audio.play('gear_pickup', { volume: 0.3 });
      this.ui.floaters?.spawn(at('me'), `🎲 You: ${mine[0]} + ${mine[1]} = ${mySum}`, 'crit');
      T(1500, () => {
        const hers = roll(), herSum = hers[0] + hers[1];
        audio.play('gear_pickup', { volume: 0.3 });
        this.ui.floaters?.spawn(at('her'), `🎲 Rosalind: ${hers[0]} + ${hers[1]} = ${herSum}`, 'crit');
        T(1400, () => {
          if (herSum === mySum) {
            this._dateSay(pm, this._dateFresh(['A tie! Again. Roll again, hero.', 'Dead even. The dice cannot decide between us.', 'Same! Ha. Once more, then.']), 2400);
          } else {
            const herWon = herSum > mySum;
            if (herWon) sc.her++; else sc.me++;
            this._dateSay(pm, this._dateFresh(herWon ? L.DICE_HER_ROUND_WIN : L.DICE_HER_ROUND_LOSE), 2600);
            this.ui.floaters?.spawn(at(herWon ? 'her' : 'me'), `${sc.me} : ${sc.her}`, 'crit');
          }
          T(3200, () => { if (sc.me >= 2 || sc.her >= 2 || sc.round >= 6) finale(); else round(); });
        });
      });
    };
    this._dateSay(pm, this._dateMemoryLine('dice') || this._dateFresh(L.DICE_INTRO), 3200);
    T(3600, round);
  },

  // ---- walking dates -------------------------------------------------------
  // Spots: hearth for 'dance' and 'song', a window for 'window'. Always an
  // open floor tile (never inside furniture), else the hero's own spot.
  _dateSpot(kind) {
    const p = this.player, dm = this.dungeonMeshes || {};
    let cands;
    if (kind === 'window') {
      // east wall windows sit at z 3.2 / 6.8 (x 31), west at z 4.4 / 10.8 (x 1); stand 2 in from the glass
      cands = [[29, 6.8], [29, 3.2], [3, 4.4], [3, 10.8], [29, 5.2], [29, 8.2], [3, 6], [3, 9.5]];
    } else {
      const hp = dm.hearthPos || { x: p.pos.x - 2, z: p.pos.z };
      cands = [[-2.5, 0.8], [-2.5, -0.8], [-3.3, 0.8], [-2.2, 2.0], [-3.0, 1.8], [-2.2, -2.0], [-3.4, -0.6]].map(([ox, oz]) => [hp.x + ox, hp.z + oz]);
    }
    // nearest open candidate to the hero first
    const extra = kind === 'window' ? cands.splice(4) : []; // fallbacks stay behind the real window centres
    cands.sort((a, b) => Math.hypot(a[0] - p.pos.x, a[1] - p.pos.z) - Math.hypot(b[0] - p.pos.x, b[1] - p.pos.z));
    cands.push(...extra);
    for (const [x, z] of cands) if (this.isWalkable(x, z, kind === 'window' ? 0.55 : 0.8)) return { x, z };
    return { x: p.pos.x, z: p.pos.z };
  },

  // The first open floor point on the straight line from `from` toward `to`:
  // the aisle spot in front of a stool or bench seat (a seat sits inside its
  // table or counter collider, so a collision-checked walk out of or into it
  // wedges; see the bar-drink walk in _buyScene).
  _dateFront(from, to) {
    if (this.isWalkable(from.x, from.z, 0.3)) return { x: from.x, z: from.z };
    const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz) || 1;
    for (let s = 0.1; s < d; s += 0.1) {
      const x = from.x + dx / d * s, z = from.z + dz / d * s;
      if (this.isWalkable(x, z, 0.3)) return { x, z };
    }
    return { x: to.x, z: to.z };
  },

  rosalindDate(kind, pm) {
    this.ui.closeFlirt?.();
    if (this._diceScene || this._danceScene || !pm || !pm.mesh) return;
    (pm._dateAt ||= {})[kind] = performance.now();
    const again = (pm._dateCount ||= {})[kind] > 0;
    pm._dateCount[kind] = (pm._dateCount[kind] || 0) + 1;
    const p = this.player;
    const spot = this._dateSpot(kind);
    const mySeat = this.seatedAt || null;
    if (mySeat) this._standFromSeat();
    const herHome = { x: pm.mesh.position.x, y: pm.mesh.position.y, z: pm.mesh.position.z, ry: pm.mesh.rotation.y, seat: pm.seat };
    const myHome = { x: mySeat ? mySeat.x : p.pos.x, z: mySeat ? mySeat.z : p.pos.z };
    // each walker goes: aisle front of the seat, the spot (offset a hand from the
    // other walker), and back the same way
    const along = kind === 'window'; // side by side along the wall, not toward it
    const sideP = { x: spot.x + (along ? 0 : 0.35), z: spot.z + (along ? 0.4 : 0) }, sideH = { x: spot.x - (along ? 0 : 0.35), z: spot.z - (along ? 0.4 : 0) };
    const myFront = this._dateFront(myHome, spot), herFront = this._dateFront(herHome, spot);
    const sc = this._danceScene = {
      pm, kind, phase: 'toFloor', t: 0, spot,
      pWalk: { x: p.pos.x, z: p.pos.z },
      pLegs: [myFront, sideP], pLeg: 0, hLegs: [herFront, sideH], hLeg: 0, pStuck: 0, hStuck: 0,
      myBack: [myFront, myHome], herBackLegs: [herFront, herHome], myHome,
      mySeat, herBack: herHome, said: {}, stepT: 0, hStepT: 0, sway: 0, hold: 0,
    };
    p.mesh.rotation.order = 'YXZ'; pm.mesh.rotation.order = 'YXZ';
    pm.seat = null; pm.x = pm.mesh.position.x; pm.z = pm.mesh.position.z;
    const ask = { dance: L.DANCE_ASK, song: again ? L.SONG_ASK_AGAIN : L.SONG_ASK, window: again ? L.WINDOW_ASK_AGAIN : L.WINDOW_ASK }[kind];
    this._dateSay(pm, this._dateMemoryLine(kind) || this._dateFresh(ask), 3000);
    this._npcWitness?.({ dance: 'danced with Rosalind by the hearth', song: 'sang by the fire with Rosalind', window: 'watched the town lights with Rosalind' }[kind]);
  },
  rosalindDance(pm) { this.rosalindDate('dance', pm); },

  // one walker step along a leg list; returns true when the last leg is done.
  // Collision-checked on both axes (slides round furniture); free when the
  // walker starts or ends inside a collider (a seat); progress is real
  // displacement, and a wedged leg snaps to its end after 0.6 s.
  _dateStep(pos, legs, key, stuckKey, sc, dt, speed, rad) {
    const i = sc[key];
    if (i >= legs.length) return true;
    const tgt = legs[i], dx = tgt.x - pos.x, dz = tgt.z - pos.z, d = Math.hypot(dx, dz);
    if (d <= 0.1) { sc[key]++; sc[stuckKey] = 0; return sc[key] >= legs.length; }
    const sd = Math.min(d, speed * dt), ox = pos.x, oz = pos.z;
    const nx = ox + dx / d * sd, nz = oz + dz / d * sd;
    const free = !this.isWalkable(ox, oz, rad) || !this.isWalkable(tgt.x, tgt.z, rad);
    if (free || this.isWalkable(nx, oz, rad)) pos.x = nx;
    if (free || this.isWalkable(pos.x, nz, rad)) pos.z = nz;
    const moved = Math.hypot(pos.x - ox, pos.z - oz) > sd * 0.25;
    sc[stuckKey] = moved ? 0 : sc[stuckKey] + dt;
    if (sc[stuckKey] > 0.6) { pos.x = tgt.x; pos.z = tgt.z; sc[stuckKey] = 0; }
    pos._moved = moved; pos._dx = dx; pos._dz = dz;
    return false;
  },

  _updateDanceScene(dt) {
    const sc = this._danceScene;
    if (!sc) return;
    if (!this.inTavern || this.inUpstairs || !sc.pm.mesh) { this._danceAbort(); return; }
    const p = this.player, pm = sc.pm, nm = pm.mesh;
    sc.t += dt;
    const walkP = (legs, key) => {
      const done = this._dateStep(sc.pWalk, legs, key, 'pStuck', sc, dt, 2.5, 0.3);
      p.pos.x = sc.pWalk.x; p.pos.z = sc.pWalk.z; p.pos.y = 0;
      if (!done && sc.pWalk._moved) {
        p.aimAngle = Math.atan2(sc.pWalk._dz, sc.pWalk._dx); p.faceAimTimer = 0.2;
        p.scriptedSpeed = p.moveSpeed || p.speed || 4;
        sc.stepT -= dt; if (sc.stepT <= 0) { sc.stepT = 0.34; audio.play('footstep', { volume: 0.4 }); }
      } else p.scriptedSpeed = 0;
      return done;
    };
    const walkH = (legs, key) => {
      const hp = { x: nm.position.x, z: nm.position.z, _moved: false };
      const done = this._dateStep(hp, legs, key, 'hStuck', sc, dt, 2.4, 0.25);
      // give way: step out of a 0.7 circle round the hero while still on the way
      const ex = hp.x - p.pos.x, ez = hp.z - p.pos.z, ed = Math.hypot(ex, ez) || 1;
      if (!done && ed < 0.7 && sc[key] === 0) {
        const tx = hp.x + ex / ed * (0.7 - ed), tz = hp.z + ez / ed * (0.7 - ed);
        if (this.isWalkable(tx, tz, 0.25)) { hp.x = tx; hp.z = tz; }
      }
      if (!done && hp._moved) {
        nm.rotation.y = Math.atan2(hp._dx, hp._dz);
        nm.position.x = hp.x; nm.position.z = hp.z; nm.position.y = 0;
        pm.tick?.(dt, 2.4);
        sc.hStepT -= dt; if (sc.hStepT <= 0) { sc.hStepT = 0.36; audio.play('footstep', { volume: 0.25 }); }
      } else { nm.position.x = hp.x; nm.position.z = hp.z; pm.tick?.(dt, 0); }
      pm.x = nm.position.x; pm.z = nm.position.z;
      return done;
    };
    const aff = pm.affinity || 0, warm = aff >= 6;

    if (sc.phase === 'toFloor') {
      if (sc.t < 1.2) { p.pos.x = sc.pWalk.x; p.pos.z = sc.pWalk.z; nm.position.y = 0; return; } // a beat to stand up
      const a = walkP(sc.pLegs, 'pLeg'), b = walkH(sc.hLegs, 'hLeg');
      if ((a && b) || sc.t > 12) {
        sc.phase = 'hold'; sc.t = 0; sc.sway = 0;
        if (sc.kind === 'window') { // stand shoulder to shoulder, both facing the glass
          const wz = sc.spot.x > 16 ? 1 : -1; // which wall: east (+x) or west
          p.aimAngle = wz > 0 ? 0 : Math.PI; p.faceAimTimer = 0.4;
          nm.rotation.y = wz > 0 ? Math.PI / 2 : -Math.PI / 2;
        } else audio.play('level_up', { volume: 0.22 }); // a small sting as the music swells
        this.ui.floaters?.spawn({ x: sc.spot.x, y: 1.4, z: sc.spot.z }, sc.kind === 'window' ? '🌃' : '🎵', 'crit');
      }
      return;
    }
    if (sc.phase === 'hold') {
      sc.sway += dt;
      const t = sc.sway, cx = sc.spot.x, cz = sc.spot.z;
      const say = (k, bank, ms = 3000) => { if (!sc.said[k]) { sc.said[k] = 1; this._dateSay(pm, this._dateFresh(bank), ms); } };
      if (sc.kind === 'dance') {
        const th = t * 0.8, r = 0.34;
        // slow turn in a circle, hands joined; both bob and rock to the beat
        sc.pWalk.x = cx + Math.cos(th) * r; sc.pWalk.z = cz + Math.sin(th) * r;
        p.pos.x = sc.pWalk.x; p.pos.z = sc.pWalk.z; p.scriptedSpeed = 0;
        p.pos.y = Math.abs(Math.sin(t * 3.4)) * 0.05;
        p.aimAngle = Math.atan2(cz - p.pos.z, cx - p.pos.x) + Math.sin(t * 1.7) * 0.25; p.faceAimTimer = 0.2;
        nm.position.x = cx - Math.cos(th) * r; nm.position.z = cz - Math.sin(th) * r;
        nm.position.y = Math.abs(Math.sin(t * 3.4 + 0.6)) * 0.05;
        nm.rotation.y = Math.atan2(p.pos.x - nm.position.x, p.pos.z - nm.position.z) + Math.sin(t * 1.7) * 0.25;
        nm.rotation.z = Math.sin(t * 1.7) * 0.06; p.mesh.rotation.z = -Math.sin(t * 1.7) * 0.06;
        pm.x = nm.position.x; pm.z = nm.position.z;
        if (t > 3.5 && !sc.said.mid) { say('mid', L.DANCE_MID); this.ui.floaters?.spawn({ x: cx, y: 1.5, z: cz }, '💕', 'crit'); }
      } else {
        // standing side by side: a gentle sway only, she stays where she stopped
        nm.position.y = 0;
        p.pos.x = sc.pWalk.x; p.pos.z = sc.pWalk.z; p.scriptedSpeed = 0;
        p.mesh.rotation.z = Math.sin(t * 1.1) * 0.03; nm.rotation.z = -Math.sin(t * 1.1) * 0.03;
        if (sc.kind === 'song') {
          // face the fire
          const hp = this.dungeonMeshes?.hearthPos;
          if (hp) { p.aimAngle = Math.atan2(hp.z - p.pos.z, hp.x - p.pos.x); p.faceAimTimer = 0.2; nm.rotation.y = Math.atan2(hp.x - nm.position.x, hp.z - nm.position.z); }
          if (t > 0.5) say('v1', L.SONG_VERSE_1, 3400);
          if (t > 4.2) say('v2', L.SONG_VERSE_2, 3400);
          if (t > 7.9) { say('v3', warm ? L.SONG_VERSE_3_WARM : L.SONG_VERSE_3_COOL, 3400); if (!sc.said.n) { sc.said.n = 1; this.ui.floaters?.spawn({ x: cx, y: 1.5, z: cz }, '🎵', 'crit'); } }
        } else {
          if (t > 1) say('m1', L.WINDOW_MID, 3600);
          if (t > 5) say('m2', warm ? L.WINDOW_MID_WARM : L.WINDOW_MID, 3600);
        }
        pm.tick?.(dt, 0);
      }
      const holdFor = sc.kind === 'song' ? 12 : sc.kind === 'dance' ? 8 : 9;
      if (t > holdFor) {
        sc.phase = 'back'; sc.t = 0; sc.myLeg = 0; sc.herLeg = 0; sc.pStuck = 0; sc.hStuck = 0;
        p.mesh.rotation.z = 0; nm.rotation.z = 0; p.pos.y = 0; nm.position.y = 0;
        sc.pWalk.x = p.pos.x; sc.pWalk.z = p.pos.z;
        pm.affinity = Math.min(8, (pm.affinity || 0) + (sc.kind === 'dance' ? 1 : (pm._dateCount[sc.kind] === 1 ? 1 : 0)));
        this.requestSave?.();
        this._dateSay(pm, this._dateFresh(sc.kind === 'dance' ? L.DANCE_END : sc.kind === 'song' ? (warm ? L.SONG_END_WARM : L.SONG_END_COOL) : L.WINDOW_END), 3200);
      }
      return;
    }
    if (sc.phase === 'back') {
      const a = walkP(sc.myBack, 'myLeg'), b = walkH(sc.herBackLegs, 'herLeg');
      if ((a && b) || sc.t > 12) {
        const hb = sc.herBack;
        nm.position.set(hb.x, hb.y, hb.z); nm.rotation.y = hb.ry; pm.seat = hb.seat;
        pm.x = hb.x; pm.z = hb.z;
        if (sc.mySeat) { this.seatedAt = sc.mySeat; this._seatCd = performance.now() + 1200; }
        this._danceAbort(true);
        this.flirtChat(pm);
      }
    }
  },

  _danceAbort(done) {
    const sc = this._danceScene;
    if (!sc) return;
    this._danceScene = null;
    const p = this.player;
    if (p?.mesh) { p.mesh.rotation.z = 0; p.mesh.rotation.order = 'XYZ'; p.pos.y = 0; }
    p.scriptedSpeed = 0;
    if (sc.pm?.mesh) { sc.pm.mesh.rotation.z = 0; sc.pm.mesh.rotation.order = 'XYZ'; sc.pm.mesh.position.y = sc.herBack?.y ?? 0; }
    if (!done && sc.pm?.mesh && sc.herBack) {
      const hb = sc.herBack;
      sc.pm.mesh.position.set(hb.x, hb.y, hb.z); sc.pm.mesh.rotation.y = hb.ry; sc.pm.seat = hb.seat;
      sc.pm.x = hb.x; sc.pm.z = hb.z;
    }
  },

  _diceAbort() {
    const sc = this._diceScene;
    if (!sc) return;
    this._diceScene = null;
    for (const id of sc.timers) clearTimeout(id);
  },
};

export function installDateBeats(Game) {
  Object.assign(Game.prototype, methods);
}
