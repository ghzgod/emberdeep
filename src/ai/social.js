// Tavern social simulation (1038/1039): persistent NPC personalities that drift
// with events, an opinion graph between the regulars (and the player), and the
// bar fights that grow out of feuds. Runs on plain rules, so it works offline;
// describe() feeds the same state to the banter dialogue prompt.
import { roaster } from './roaster.js';
import { audio } from '../core/audio.js';

export const NPC_IDS = ['magda', 'drunk', 'patron', 'rosalind'];
const ALL = [...NPC_IDS, 'player'];
const FIGHTERS = ['drunk', 'patron', 'rosalind'];
const NAME = { magda: 'Magda', drunk: 'Bram', patron: 'the patron', rosalind: 'Rosalind', player: 'you' };
const PRONOUN = { magda: 'she', drunk: 'he', patron: 'she', rosalind: 'she' };

const FEUD_AT = -6;          // opinion at or below this starts a feud
const FEUD_ROLL_S = 60;      // one fight roll per minute
const FIGHT_COOLDOWN_MS = 8 * 60 * 1000;
const FLIRT_QUIET_MS = 2 * 60 * 1000;
const WALK_SPEED = 2.6;
const EXCHANGE_S = 1.5;
const TICK_S = 1;            // the sim ticks at 1 Hz; only a live fight or walk runs per frame
const SLOW_S = 60;           // decay and random walk once a minute
const GOSSIP_S = 90;         // two friendly NPCs compare notes about the hero
const SEAT_APART = 2.6;      // closer than this counts as sitting together
const ARGUE_GAP_MS = 5 * 60 * 1000; // at most one argument in five minutes, so a sour pair cannot snowball
const SEAT_COOLDOWN_MS = 3 * 60 * 1000;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const pickOf = (arr) => arr[Math.floor(Math.random() * arr.length)];

function seedTraits() {
  return {
    magda: { warmth: 0.7, temper: 0.35, humour: 0.5, pride: 0.65 },      // warm but stern
    drunk: { warmth: 0.6, temper: 0.78, humour: 0.88, pride: 0.18 },     // jovial, short-fused, humble
    patron: { warmth: 0.3, temper: 0.55, humour: 0.72, pride: 0.85 },    // dry wit, proud
    rosalind: { warmth: 0.78, temper: 0.4, humour: 0.72, pride: 0.45 },  // warm, playful
  };
}

const SEED = seedTraits();

function seedOpinions() {
  const o = {};
  for (const a of ALL) { o[a] = {}; for (const b of ALL) if (a !== b) o[a][b] = 0; }
  // a little history so the room is not a blank slate
  o.drunk.patron = -2; o.patron.drunk = -2;
  o.drunk.rosalind = 1; o.rosalind.drunk = 1;
  o.magda.drunk = -1; o.magda.patron = 0; o.magda.rosalind = 1;
  o.rosalind.magda = 1; o.drunk.magda = 1;
  return o;
}

// Fighting words. Clean pool for the default build, a saltier pool in 18+ mode.
export const FIGHT_LINES_CLEAN = [
  'Take that back, you dolt!', 'Put \'em up, then!', 'That\'s been coming for a year!',
  'Say it to my face again!', 'Hands off, you great lump!', 'I\'ll teach you some manners!',
  'Is that all you\'ve got?', 'Come on then, try me!', 'You started this!',
  'Not in my seat, you don\'t!', 'Back off, I\'m warning you!', 'You\'ll regret that, I swear it!',
  'Step outside and say that!', 'Hold still, you slippery fool!', 'Not another word out of you!',
];
export const FIGHT_LINES_ADULT = [
  'Take that back, you bloody bastard!', 'Piss off, you arse!', 'I\'ll knock your damn teeth out!',
  'You sodding coward, come here!', 'Go to hell, you smug prick!', 'Bloody hell, you hit like a goose!',
  'Shut your damn mouth!', 'You\'ve had this coming, you arse!', 'Come on then, you bastard!',
  'Damn you, hold still!', 'I\'ll wipe that smirk off, you git!', 'What the hell was that?',
  'Kiss my arse, then!', 'You son of a goat, I\'ll end you!', 'Bugger off or bleed!',
  'To hell with you and your whole mouth!', 'Is that all, you wet sod?',
  'Don\'t you dare touch me, you bastard!', 'Not in my damn seat, arsehole!', 'I\'ll bloody well flatten you!',
];
export const BREAKUP_LINES = [
  'That\'s ENOUGH, the pair of you! Not in my house!',
  'Sit down before I bar you both for a week!',
  'I just mopped that floor! Back to your seats, now!',
  'Enough! One more swing and you drink in the street!',
  'Break it up! I\'ve no spare furniture for your tempers!',
  'Seats. Both of you. Now. I won\'t say it twice.',
];
const THANKS_LINES = [
  'Thank you, love. Quick hands. Now, you two, sit.',
  'Well done. Somebody in here has sense. Sit, the pair of you.',
  'Good of you to step in, love. Back to your seats, you lot.',
];

// Tiny sentiment heuristic for one spoken line: -1 snipe, +1 warm, 0 neutral.
const NEG = /\b(idiot|fool|shut (up|it)|drown|useless|stupid|rubbish|pathetic|liar|moron|clown|dolt|wretch|insufferable|sneer|nonsense|complain|annoying|rude|shame|disgrace|windbag|ridiculous|tiresome|enough already|not this again|again\?|move tables|sour|smug|your fault|blames?|scam|regret|loser|bore|boring|get lost|out of my|stop it|watch it|you better stop|settle down)\b|\bsmells?\b/i;
const POS = /\b(friend|dear|lovely|well said|agreed|right you are|cheers|bless|thank|thanks|good (man|lass|girl|to see)|true enough|fair enough|you're right|brilliant|clever|wonderful|best|gem|never change|on me|my round|pull up|saved you|honest|glad|love it|handsome|romantic|good company)\b/i;
export function lineTone(text) {
  const t = String(text || '');
  const neg = NEG.test(t), pos = POS.test(t);
  if (neg && !pos) return -1;
  if (pos && !neg) return 1;
  return 0;
}

export class Social {
  constructor(game) {
    this.game = game;
    this.fight = null;
    this._feudT = 0;
    this._acc = 0;
    this._slowT = 0;
    this._gossipT = 0;
    this.mover = null;
    this._bt = null;
    this._gates = {};
    this._flirtSeen = false;
    this._lastFlirtAt = 0;
    this.reset();
  }

  // ---------------- state ----------------
  reset() {
    this.traits = seedTraits();
    this.opinion = seedOpinions();
    this.lastFightAt = 0;
    this.lastFight = null;
    this.fight = null;
    this.mover = null;
    this._feudT = 0;
    this.lastSeatAt = 0;
    this.arguments = 0;
    this.lastArgumentAt = 0;
  }

  serialize() {
    return {
      v: 1,
      traits: this.traits,
      opinion: this.opinion,
      lastFightAt: this.lastFightAt,
      lastFight: this.lastFight,
    };
  }

  load(data) {
    this.reset();
    if (!data || typeof data !== 'object') return;
    for (const id of NPC_IDS) {
      const src = data.traits?.[id];
      if (!src) continue;
      for (const k of Object.keys(this.traits[id])) {
        if (Number.isFinite(src[k])) this.traits[id][k] = clamp(src[k], 0, 1);
      }
    }
    for (const a of ALL) for (const b of ALL) {
      if (a === b) continue;
      const v = data.opinion?.[a]?.[b];
      if (Number.isFinite(v)) this.opinion[a][b] = clamp(v, -10, 10);
    }
    if (Number.isFinite(data.lastFightAt)) this.lastFightAt = data.lastFightAt;
    if (data.lastFight && FIGHTERS.includes(data.lastFight.a) && FIGHTERS.includes(data.lastFight.b)) {
      this.lastFight = { a: data.lastFight.a, b: data.lastFight.b, at: Number(data.lastFight.at) || 0, air: !!data.lastFight.air };
    }
  }

  trait(id, k) { return this.traits[id]?.[k] ?? 0.5; }
  op(a, b) { return this.opinion[a]?.[b] ?? 0; }

  _addOp(a, b, d) {
    if (!this.opinion[a] || this.opinion[a][b] === undefined || a === b) return;
    this.opinion[a][b] = clamp(this.opinion[a][b] + d, -10, 10);
  }

  _drift(id, k, dir, mag = 1) {
    const t = this.traits[id];
    if (!t || t[k] === undefined) return;
    const step = rnd(0.02, 0.05) * mag + rnd(-0.01, 0.01);
    t[k] = clamp(t[k] + dir * step, 0, 1);
  }

  // Same event from the same NPC within a few seconds only counts once, so
  // mashing a chat key cannot sweep a personality to an extreme.
  _gate(kind, npc, ms = 15000) {
    const key = kind + '|' + npc;
    const now = performance.now();
    if (now - (this._gates[key] || -1e9) < ms) return false;
    this._gates[key] = now;
    return true;
  }

  // What the hero does to one NPC ripples out: whoever likes that NPC warms to
  // the hero for kindness (and cools for rudeness), whoever resents them does
  // the opposite (1039).
  _gossip(npc, d) {
    for (const o of NPC_IDS) {
      if (o === npc) continue;
      this._addOp(o, 'player', d * (this.op(o, npc) / 10) * 0.5);
    }
  }

  // Favouring one regular stirs envy in the others toward the favoured (1039).
  _favour(npc, mag) {
    for (const o of FIGHTERS) {
      if (o === npc) continue;
      this._addOp(o, npc, -mag * (0.5 + 0.5 * this.trait(o, 'pride')));
    }
  }

  // True when this NPC has soured on the hero enough to be curt, false when warm
  // enough to soften a naturally gruff regular (1038).
  sour(id) { return this.op(id, 'player') <= -4; }
  fond(id) { return this.op(id, 'player') >= 4; }

  // ---------------- events ----------------
  event(kind, d = {}) {
    const npc = d.npc;
    const known = NPC_IDS.includes(npc);
    switch (kind) {
      case 'player_kind':
        if (!known || !this._gate(kind, npc)) return;
        this._drift(npc, 'warmth', 1);
        this._addOp(npc, 'player', 1);
        this._gossip(npc, 1);
        break;
      case 'player_rude':
        if (!known || !this._gate(kind, npc)) return;
        this._drift(npc, 'temper', 1);
        this._drift(npc, 'warmth', -1, 0.6);
        this._addOp(npc, 'player', -2);
        this._gossip(npc, -2);
        break;
      case 'player_bought_drink':
        if (!known || !this._gate(kind, npc, 8000)) return;
        this._drift(npc, 'warmth', 1);
        this._addOp(npc, 'player', 1.5);
        // Rosalind's jealous streak: a drink for someone else sours her a notch
        if (npc !== 'rosalind') { this._addOp('rosalind', 'player', -0.3); this._addOp('rosalind', npc, -0.3); }
        this._gossip(npc, 1.5);
        this._favour(npc, 0.4);
        break;
      case 'player_flirted':
        if (!known || !this._gate(kind, npc, 8000)) return;
        this._lastFlirtAt = Date.now();
        if (npc === 'rosalind') {
          this._drift('rosalind', 'warmth', 1, 0.6); this._addOp('rosalind', 'player', 1);
          // 1039: the regular who fancies her sulks a little at the attention
          this._addOp('drunk', 'player', -0.3);
          this._addOp('drunk', 'rosalind', -0.1);
        }
        break;
      case 'npc_talk': {
        const { a, b } = d;
        if (!ALL.includes(a) || !ALL.includes(b) || a === b) return;
        const tone = d.tone || 0;
        for (const [x, y] of [[a, b], [b, a]]) {
          if (x === 'player') continue;
          const scale = 0.6 + this.trait(x, 'temper');
          const delta = tone * scale + rnd(-0.5, 0.5) * (tone === 0 ? 0.5 : 1);
          this._addOp(x, y, delta);
          if (tone < 0) this._drift(x, 'temper', 1, 0.4);
          else if (tone > 0) this._drift(x, 'warmth', 1, 0.4);
        }
        break;
      }
      case 'fight': {
        const { a, b, winner } = d;
        if (!winner || !FIGHTERS.includes(a) || !FIGHTERS.includes(b)) return;
        const loser = winner === a ? b : a;
        this._drift(winner, 'pride', 1);
        this._drift(loser, 'temper', 1);
        this._drift(loser, 'pride', -1, 0.5);
        break;
      }
      case 'boss_kill':
        for (const id of NPC_IDS) { this._addOp(id, 'player', 0.5); this._drift(id, 'warmth', 1, 0.3); }
        break;
      case 'bounty_done':
        this._addOp('magda', 'player', 0.4);
        this._drift('magda', 'warmth', 1, 0.3);
        break;
      default: return;
    }
    this.game?.requestSave?.();
  }

  // ---------------- ambient banter bookkeeping ----------------
  banterTurn(who, text) {
    if (!ALL.includes(who)) return;
    const bt = this._bt || (this._bt = { who: new Set(), sum: 0 });
    bt.who.add(who);
    bt.sum += lineTone(text);
  }

  // The room's conversation was dropped (hero left the floor): forget the forced tone.
  banterAbort() { this._bt = null; }

  banterEnd() {
    const bt = this._bt;
    this._bt = null;
    if (!bt) return;
    const ids = [...bt.who].filter((w) => NPC_IDS.includes(w));
    if (ids.length < 2) return;
    const tone = bt.force || (bt.sum >= 1 ? 1 : bt.sum <= -1 ? -1 : 0);
    if (bt.force === -1) { this.arguments++; this.lastArgumentAt = Date.now(); } // counted once the snipe has played
    this.event('npc_talk', { a: ids[0], b: ids[1], tone });
  }

  // Canned banter that follows the mood between two speakers. Returns null when
  // there is nothing special to say (the caller falls back to its usual source).
  tonedConvo(pair) {
    if (!pair || pair.length < 2) return null;
    const [a, b] = pair;
    if (!ALL.includes(a) || !ALL.includes(b)) return null;
    const o = (this.op(a, b) + this.op(b, a)) / 2;
    const temper = (this.trait(a, 'temper') + this.trait(b, 'temper')) / 2;
    const warmth = (this.trait(a, 'warmth') + this.trait(b, 'warmth')) / 2;
    let kind = null;
    // Magda stays civil with her customers, so only the regulars snipe (1039)
    if (o <= -3 && a !== 'magda' && b !== 'magda' && Date.now() - (this.lastArgumentAt || 0) > ARGUE_GAP_MS && Math.random() < 0.4 + 0.5 * temper) kind = 'snipe';
    else if (o >= 4 && Math.random() < 0.2 + 0.4 * warmth) kind = 'friendly';
    if (!kind) return null;
    const convo = roaster.toneConvo(kind);
    // the exchange itself settles how the pair feel afterwards, so a snipe is a
    // real argument (feud grows) and a friendly one a real bonding moment
    this._bt = { who: new Set(), sum: 0, force: kind === 'snipe' ? -1 : 1 };
    return convo;
  }

  // ---------------- describe ----------------
  describe(id) {
    const t = this.traits[id];
    if (!t) return '';
    const nm = NAME[id] === 'the patron' ? 'The patron' : NAME[id];
    const pr = PRONOUN[id];
    const words = [];
    const add = (v, hi, lo) => { if (v >= 0.66) words.push([v - 0.5, hi]); else if (v <= 0.34) words.push([0.5 - v, lo]); };
    add(t.warmth, 'warm', 'cold');
    add(t.temper, 'short-fused', 'even-tempered');
    add(t.humour, id === 'patron' ? 'dryly witty' : 'jovial', 'sullen');
    add(t.pride, 'proud', 'humble');
    words.sort((x, y) => y[0] - x[0]);
    const top = words.slice(0, 2).map((w) => w[1]);
    let mood = top.length === 2 ? `${top[0]} but ${top[1]}` : top.length === 1 ? top[0] : 'easygoing';
    if (id === 'magda') mood += ' and short on patience for brawls';
    const resent = [], fond = [];
    for (const o of ALL) {
      if (o === id) continue;
      const v = this.op(id, o);
      const label = o === 'player' ? 'you' : NAME[o];
      if (v <= -5) resent.push(label); else if (v >= 5) fond.push(label);
    }
    const parts = [];
    if (resent.length) {
      let tail = '';
      const lf = this.lastFight;
      if (lf && !lf.air && (lf.a === id || lf.b === id) && resent.includes(NAME[lf.a === id ? lf.b : lf.a])) tail = ` after their recent fight`;
      parts.push(`${pr} resents ${resent.join(' and ')}${tail}`);
    }
    if (fond.length) parts.push(`${resent.length ? 'is' : pr + ' is'} fond of ${fond.join(' and ')}`);
    const feel = parts.length ? `; ${parts.join(' and ')}` : '';
    return `${nm} is ${mood} tonight${feel}.`;
  }

  describeAll() {
    return FIGHTERS.map((id) => this.describe(id)).filter(Boolean).join(' ');
  }

  // ---------------- patron lookup ----------------
  _pms() { return this.game.dungeonMeshes?.patronMeshes || []; }
  pmOf(id) {
    const pms = this._pms();
    if (id === 'rosalind') return pms.find((p) => p.flirty) || null;
    if (id === 'drunk') return pms.find((p) => p.drunk) || null;
    if (id === 'patron') return pms.find((p) => !p.flirty && !p.drunk) || null;
    return null;
  }
  idOf(pm) {
    if (!pm) return null;
    if (pm.flirty) return 'rosalind';
    if (pm.drunk) return 'drunk';
    return this.pmOf('patron') === pm ? 'patron' : null;
  }

  // ---------------- tick ----------------
  // Called every frame by the game, but it only accumulates time: the sim
  // itself ticks at 1 Hz. A live brawl or a seat walk is the one thing that
  // runs per frame, and only for the few seconds it lasts. Nothing allocates.
  update(dt) {
    dt = Math.min(0.1, dt || 0);
    if (this.fight) { this._updateFight(dt); return; }
    if (this.mover) { this._updateMover(dt); return; }
    this._acc += dt;
    if (this._acc < TICK_S) return;
    const step = Math.min(this._acc, 5);
    this._acc = 0;
    this._tick(step);
  }

  _tick(step) {
    const g = this.game;
    this._slowT += step;
    if (this._slowT >= SLOW_S) { this._slowT = 0; this._slow(); }
    this._gossipT += step;
    if (this._gossipT >= GOSSIP_S) { this._gossipT = 0; this._compareNotes(); }
    const talkingToRos = !!(g._flirtActive || g.ui?._flirtPm);
    if (talkingToRos) {
      this._lastFlirtAt = Date.now();
      if (!this._flirtSeen) { this._flirtSeen = true; this.event('player_flirted', { npc: 'rosalind' }); }
    } else this._flirtSeen = false;

    if (!this._floorOk()) return;
    this._feudT += step;
    if (this._feudT >= FEUD_ROLL_S) {
      this._feudT = 0;
      this._feudRoll();
    }
    this._seatCheck();
  }

  // Once a minute: every opinion slides toward neutral so feuds can heal, every
  // trait eases back toward its seed, and one random trait takes a small random
  // step (the random walk that keeps two playthroughs from converging).
  _slow() {
    for (const a of ALL) for (const b of ALL) {
      if (a === b) continue;
      const v = this.opinion[a][b];
      this.opinion[a][b] = Math.abs(v) < 0.06 ? 0 : v - Math.sign(v) * 0.05;
    }
    for (const id of NPC_IDS) {
      const t = this.traits[id], seed = SEED[id];
      for (const k in t) t[k] = clamp(t[k] + (seed[k] - t[k]) * 0.02, 0, 1);
      const keys = Object.keys(t);
      const k = keys[Math.floor(Math.random() * keys.length)];
      t[k] = clamp(t[k] + rnd(-0.02, 0.02), 0, 1);
    }
  }

  // Two NPCs on good terms swap opinions of the hero, trust-weighted: a fond
  // regular talks up (or runs down) the hero to a friend (1038).
  _compareNotes() {
    const a = pickOf(NPC_IDS), b = pickOf(NPC_IDS);
    if (a === b) return;
    const trust = this.op(b, a);
    if (trust <= 0) return;
    const diff = this.op(a, 'player') - this.op(b, 'player');
    this._addOp(b, 'player', diff * 0.08 * Math.min(1, trust / 5));
  }

  _floorOk() {
    const g = this.game;
    return !!(g.inTavern && !g.inUpstairs && !g.inCellar && g.dungeonMeshes?.patronMeshes?.length);
  }

  // Scripted scenes, mid-conversation, or a fresh flirt chat keep the room calm.
  _blocked(a, b) {
    const g = this.game;
    if (!this._floorOk()) return true;
    if (g.state !== 'playing') return true;
    if (g._sceneLock || g._buyScene || g._followScene || g._stairScene || g._downStairScene || g._descendScene
      || g._cellarDescendScene || g._cellarAscendScene || g._lyingBed || g.sittingOnCouch || g._rosalindUpstairs) return true;
    if (g._flirtActive || g.ui?._flirtPm) return true;
    const now = performance.now();
    for (const id of [a, b]) {
      const pm = this.pmOf(id);
      if (!pm || pm._away || pm.mesh?.visible === false) return true;
      if (now < (pm.talkUntil || 0)) return true;
    }
    if (now < (g.dungeonMeshes?.talkGate?.magdaUntil || 0)) return true;
    if ((a === 'rosalind' || b === 'rosalind') && Date.now() - this._lastFlirtAt < FLIRT_QUIET_MS) return true;
    return false;
  }

  _feudRoll() {
    if (Date.now() - this.lastFightAt < FIGHT_COOLDOWN_MS) return;
    let best = null, bestO = FEUD_AT + 1e-9;
    for (let i = 0; i < FIGHTERS.length; i++) for (let j = i + 1; j < FIGHTERS.length; j++) {
      const a = FIGHTERS[i], b = FIGHTERS[j];
      const o = Math.min(this.op(a, b), this.op(b, a));
      if (o <= FEUD_AT && o < bestO) { best = [a, b]; bestO = o; }
    }
    if (!best) return;
    if (this._blocked(best[0], best[1])) return;
    const avgTemper = (this.trait(best[0], 'temper') + this.trait(best[1], 'temper')) / 2;
    const chance = 0.25 * (0.5 + avgTemper);
    if (Math.random() < chance) this._startFight(best[0], best[1]);
  }

  // Debug hook: start a fight right now regardless of chance, cooldown or scene.
  forceFight(a, b) {
    if (this.fight || this.mover || a === b || !FIGHTERS.includes(a) || !FIGHTERS.includes(b)) return false;
    if (!this._floorOk()) return false;
    return this._startFight(a, b);
  }

  // ---------------- refusing to sit together (1039) ----------------
  // Two regulars in a feud (or fresh off a fight with a grudge) will not share
  // a table: one gets up, walks to a free seat well away, and sits again.
  _apart(a, b) {
    if (Math.min(this.op(a, b), this.op(b, a)) <= -4) return true;
    const lf = this.lastFight;
    return !!(lf && !lf.air && Date.now() - lf.at < 4 * 60 * 1000 && ((lf.a === a && lf.b === b) || (lf.a === b && lf.b === a)));
  }

  _seatCheck() {
    if (this.mover || Date.now() - this.lastSeatAt < SEAT_COOLDOWN_MS) return;
    for (let i = 0; i < FIGHTERS.length; i++) for (let j = i + 1; j < FIGHTERS.length; j++) {
      const a = FIGHTERS[i], b = FIGHTERS[j];
      if (!this._apart(a, b)) continue;
      const pa = this.pmOf(a), pb = this.pmOf(b);
      if (!pa || !pb || Math.hypot(pa.x - pb.x, pa.z - pb.z) >= SEAT_APART) continue;
      if (this._blocked(a, b)) continue;
      // the prouder of the two stays put; Rosalind never gets up for this
      const mover = b === 'rosalind' || (a !== 'rosalind' && this.trait(a, 'pride') < this.trait(b, 'pride')) ? a : b;
      if (mover === 'rosalind') continue;
      const stay = mover === a ? pb : pa, pm = mover === a ? pa : pb;
      if (this._startMove(pm, stay)) return;
    }
  }

  // The hero's own stool (seated, or standing on it) is never a destination (1039).
  _heroHolds(s) {
    const g = this.game, p = g.player?.pos;
    return s === g.seatedAt || (!!p && Math.hypot(p.x - s.x, p.z - s.z) < 0.9);
  }

  _startMove(pm, stay) {
    const seats = this.game.dungeonMeshes?.seats || [];
    let best = null, bestD = 1e9;
    for (const s of seats) {
      if (s.kind !== 'table' && s.kind !== 'bar') continue;
      if (this.game._seatTaken(s) || this._heroHolds(s)) continue;
      if (Math.hypot(s.x - stay.x, s.z - stay.z) < 3.8) continue;
      const d = Math.hypot(s.x - pm.x, s.z - pm.z);
      if (d < bestD) { best = s; bestD = d; }
    }
    if (!best) return false;
    const perch = best.kind === 'bar' ? 0.46 : 0.4;
    this.mover = {
      pm, tx: best.x, tz: best.z, perch, yaw: Math.atan2((best.faceX ?? best.x) - best.x, (best.faceZ ?? best.z) - best.z),
      kind: best.kind, seat: best, orig: { x: pm.x, z: pm.z, y: pm.mesh.position.y, ry: pm.mesh.rotation.y }, phase: 'rise', t: 0, y0: pm.mesh.position.y, stuckT: 0,
    };
    pm._brawling = true; // out of reach while it walks (same gate as a brawl)
    this.lastSeatAt = Date.now();
    this.moves = (this.moves || 0) + 1;
    return true;
  }

  _updateMover(dt) {
    const m = this.mover, g = this.game;
    const pms = this._pms();
    if (!g.inTavern || g.inUpstairs || g.inCellar || !pms.includes(m.pm) || !m.pm.mesh) { this._endMove(true); return; }
    const pm = m.pm;
    m.t += dt;
    if (m.phase === 'rise') {
      const k = Math.min(1, m.t / 0.4);
      pm.mesh.position.y = m.y0 * (1 - k);
      if (k >= 1) { m.phase = 'walk'; m.t = 0; }
    } else if (m.phase === 'walk') {
      this._face(pm, m.tx, m.tz);
      if (this._heroHolds(m.seat) || this.game._seatTaken(m.seat)) { this._endMove(true); return; } // the hero took it mid-walk
      const done = this._slideToward(m, dt);
      if (done || m.t > 20) { m.phase = 'sit'; m.t = 0; }
    } else {
      const k = Math.min(1, m.t / 0.4);
      pm.mesh.position.y = m.perch * k;
      if (k >= 1) {
        if (this._heroHolds(m.seat)) { this._endMove(true); return; }
        this._place(pm, m.tx, m.tz, m.perch);
        pm.mesh.rotation.y = m.yaw; pm.seatYaw = m.yaw; pm.seat = m.kind;
        this._endMove(false);
      }
    }
  }

  // Walk toward the seat, sliding around tables and the counter on the axes that
  // stay walkable; the stool sits inside a collider so the last step is free.
  // Wedged for half a second: finish the walk (same snap as the bar date walk).
  _slideToward(m, dt) {
    const pm = m.pm, g = this.game;
    const dx = m.tx - pm.x, dz = m.tz - pm.z, d = Math.hypot(dx, dz);
    if (d < 0.02) return true;
    const sd = Math.min(d, WALK_SPEED * dt), ox = pm.x, oz = pm.z;
    const nx = ox + dx / d * sd, nz = oz + dz / d * sd;
    const free = d < 0.9 || !g.isWalkable(ox, oz, 0.3);
    const x = free || g.isWalkable(nx, oz, 0.3) ? nx : ox;
    const z = free || g.isWalkable(x, nz, 0.3) ? nz : oz;
    this._place(pm, x, z, pm.mesh.position.y);
    m.stuckT = Math.hypot(x - ox, z - oz) > sd * 0.25 ? 0 : m.stuckT + dt;
    if (m.stuckT > 0.6) { this._place(pm, m.tx, m.tz, pm.mesh.position.y); return true; }
    return d - sd < 0.02;
  }

  _endMove(abort) {
    const m = this.mover;
    this.mover = null;
    if (!m) return;
    m.pm._brawling = false;
    m.pm.lookTo = null;
    // aborted: back to the stool it left, not stranded in the aisle
    if (abort && m.pm.mesh) { this._place(m.pm, m.orig.x, m.orig.z, m.orig.y); m.pm.mesh.rotation.y = m.orig.ry; }
  }

  // ---------------- the fight ----------------
  _startFight(a, b) {
    const pa = this.pmOf(a), pb = this.pmOf(b);
    if (!pa || !pb || !pa.mesh || !pb.mesh) return false;
    const orig = (pm) => ({ x: pm.x, z: pm.z, y: pm.mesh.position.y, ry: pm.mesh.rotation.y });
    const ta = this.trait(a, 'temper'), tb = this.trait(b, 'temper');
    this.fight = {
      a, b, pa, pb, t: 0, phase: 'rise',
      orig: { a: orig(pa), b: orig(pb) },
      first: Math.random() < 0.5 ? 0 : 1,
      rounds: 3 + Math.floor(Math.random() * 3), round: -1, hit: false,
      winner: Math.random() < ta / (ta + tb) ? a : b,
      byPlayer: false, aT: null, bT: null,
    };
    pa._brawling = pb._brawling = true;
    this._clearBanter();
    // a heated word as they get to their feet
    this._shout(a);
    return true;
  }

  _clearBanter() {
    const g = this.game;
    g._tavernConvo = null;
    g._convoT = Math.max(g._convoT ?? 0, 20);
    this._bt = null;
  }

  _voice(id) {
    const g = this.game;
    if (id === 'drunk') return { name: 'Tipsy Regular', cast: { female: false, vi: 6, pitch: 1.1, rate: 0.95, kokoro: 'bm_daniel', kSpeed: 0.95, lite: 'expr-voice-2-m' } };
    if (id === 'rosalind') return { name: 'Rosalind', cast: { ...(g._flirtVoice?.() || {}), lite: 'expr-voice-4-f' } };
    return { name: 'Tavern Patron', cast: { female: true, vi: 3, pitch: 1.1, rate: 1.05, kokoro: 'af_sarah', kSpeed: 1.05, lite: 'expr-voice-3-f' } };
  }

  _shout(id) {
    const g = this.game;
    const pm = this.pmOf(id);
    if (!pm) return;
    const pool = g.settings?.adult18 ? FIGHT_LINES_ADULT : FIGHT_LINES_CLEAN;
    const v = this._voice(id);
    this.shouts = (this.shouts || 0) + 1;
    roaster.sayGated(g, v.name, pickOf(pool), v.cast, pm, { durationMs: 1800, priority: true });
  }

  _place(pm, x, z, y) {
    pm.mesh.position.set(x, y, z);
    pm.x = x; pm.z = z;
  }

  _face(pm, tx, tz) { pm.lookTo = { x: tx, z: tz, until: performance.now() + 400 }; }

  _stepToward(pm, tx, tz, dt) {
    const dx = tx - pm.x, dz = tz - pm.z, d = Math.hypot(dx, dz);
    if (d < 0.02) return true;
    const s = Math.min(d, WALK_SPEED * dt);
    this._place(pm, pm.x + dx / d * s, pm.z + dz / d * s, pm.mesh.position.y);
    return d - s < 0.02;
  }

  _fightValid(f) {
    const g = this.game;
    const pms = this._pms();
    return g.inTavern && !g.inUpstairs && !g.inCellar && pms.includes(f.pa) && pms.includes(f.pb) && f.pa.mesh && f.pb.mesh;
  }

  _updateFight(dt) {
    const f = this.fight, g = this.game;
    if (!this._fightValid(f)) { this._endFight(true); return; }
    if ((f.a === 'rosalind' || f.b === 'rosalind') && (g._flirtActive || g.ui?._flirtPm) && f.phase !== 'return') {
      this._enterReturn(f); return;
    }
    // keep the room's chatter quiet while they brawl
    if (g._tavernConvo) this._clearBanter();
    f.t += dt;
    const { pa, pb } = f;
    switch (f.phase) {
      case 'rise': {
        const k = Math.min(1, f.t / 0.5);
        pa.mesh.position.y = f.orig.a.y * (1 - k);
        pb.mesh.position.y = f.orig.b.y * (1 - k);
        this._face(pa, pb.x, pb.z); this._face(pb, pa.x, pa.z);
        if (k >= 1) {
          // meet in the middle, ~0.9 apart
          const mx = (pa.x + pb.x) / 2, mz = (pa.z + pb.z) / 2;
          let dx = pb.x - pa.x, dz = pb.z - pa.z;
          const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
          f.aT = { x: mx - dx * 0.45, z: mz - dz * 0.45 };
          f.bT = { x: mx + dx * 0.45, z: mz + dz * 0.45 };
          f.dir = { x: dx, z: dz };
          f.phase = 'walk'; f.t = 0;
          this._shout(f.b);
        }
        break;
      }
      case 'walk': {
        this._face(pa, f.bT.x, f.bT.z); this._face(pb, f.aT.x, f.aT.z);
        const da = this._stepToward(pa, f.aT.x, f.aT.z, dt);
        const db = this._stepToward(pb, f.bT.x, f.bT.z, dt);
        if ((da && db) || f.t > 10) {
          this._place(pa, f.aT.x, f.aT.z, 0); this._place(pb, f.bT.x, f.bT.z, 0);
          f.phase = 'brawl'; f.t = 0; f.round = -1;
        }
        break;
      }
      case 'brawl': {
        this._face(pa, pb.x, pb.z); this._face(pb, pa.x, pa.z);
        const idx = Math.min(f.rounds - 1, Math.floor(f.t / EXCHANGE_S));
        if (f.t >= f.rounds * EXCHANGE_S) { this._shoveReset(f); this._enterBreak(f); break; }
        if (idx !== f.round) { f.round = idx; f.hit = false; this._shout((idx + f.first) % 2 === 0 ? f.a : f.b); }
        const u = (f.t - idx * EXCHANGE_S) / EXCHANGE_S;
        const attackerIsA = (idx + f.first) % 2 === 0;
        const lunge = u < 0.12 ? u / 0.12 : u < 0.3 ? 1 - (u - 0.12) / 0.18 : 0;
        const knock = u < 0.12 ? 0 : u < 0.25 ? (u - 0.12) / 0.13 : u < 0.7 ? 1 - (u - 0.25) / 0.45 : 0;
        if (u >= 0.12 && !f.hit) { f.hit = true; this._impact(attackerIsA ? pb : pa); }
        const sgn = attackerIsA ? 1 : -1; // direction a -> b is +dir
        const att = attackerIsA ? { pm: pa, base: f.aT } : { pm: pb, base: f.bT };
        const def = attackerIsA ? { pm: pb, base: f.bT } : { pm: pa, base: f.aT };
        this._place(att.pm, att.base.x + f.dir.x * sgn * lunge * 0.25, att.base.z + f.dir.z * sgn * lunge * 0.25, 0);
        this._place(def.pm, def.base.x + f.dir.x * sgn * knock * 0.3, def.base.z + f.dir.z * sgn * knock * 0.3, 0);
        att.pm.mesh.rotation.z = 0;
        def.pm.mesh.rotation.z = knock * 0.32 * sgn;
        break;
      }
      case 'break': {
        this._face(pa, g.dungeonMeshes.barkeepPos?.x ?? pa.x, g.dungeonMeshes.barkeepPos?.z ?? pa.z);
        this._face(pb, g.dungeonMeshes.barkeepPos?.x ?? pb.x, g.dungeonMeshes.barkeepPos?.z ?? pb.z);
        if (f.t >= 3.0) this._enterReturn(f);
        break;
      }
      case 'return': {
        let done = true;
        for (const [pm, o] of [[pa, f.orig.a], [pb, f.orig.b]]) {
          this._face(pm, o.x, o.z);
          const arrived = this._stepToward(pm, o.x, o.z, dt);
          const near = Math.hypot(o.x - pm.x, o.z - pm.z) < 0.6;
          if (near) pm.mesh.position.y += (o.y - pm.mesh.position.y) * Math.min(1, dt * 6);
          pm.mesh.rotation.z *= Math.max(0, 1 - dt * 8);
          if (!(arrived && Math.abs(pm.mesh.position.y - o.y) < 0.01)) done = false;
        }
        if (done || f.t > 14) this._endFight(false);
        break;
      }
      default: break;
    }
  }

  _shoveReset(f) { f.pa.mesh.rotation.z = 0; f.pb.mesh.rotation.z = 0; }

  _impact(def) {
    const g = this.game;
    audio.play('sword_hit', { volume: 0.45, rate: 0.75, pos: { x: def.x, z: def.z } });
    this.hits = (this.hits || 0) + 1;
    g.particles?.burst(def.x, 1.0, def.z, 9, 0xd8d0c0, { speed: 2.4, life: 0.35, size: 0.1, up: 1 });
  }

  _enterBreak(f) {
    f.phase = 'break'; f.t = 0;
    this._shoveReset(f);
    const g = this.game;
    const line = f.byPlayer ? pickOf(THANKS_LINES) : pickOf(BREAKUP_LINES);
    if (typeof g._magdaSay === 'function') g._magdaSay(line, 3200);
    else roaster.sayGated(g, 'Magda the Barkeep', line, { female: true, vi: 3, pitch: 1.15, rate: 0.95, kokoro: 'af_kore', kSpeed: 0.95 }, g.dungeonMeshes.barkeepPos, { priority: true, durationMs: 3200 });
    this._resolve(f);
  }

  _enterReturn(f) {
    this._shoveReset(f);
    if (!f.resolved) this._resolve(f);
    f.phase = 'return'; f.t = 0;
  }

  // Outcome: cleared the air (+2) or a grudge (-1), pride-weighted; winner by temper.
  _resolve(f) {
    if (f.resolved) return;
    f.resolved = true;
    const { a, b } = f;
    const pride = (this.trait(a, 'pride') + this.trait(b, 'pride')) / 2;
    const air = Math.random() > 0.15 + 0.7 * pride;
    const d = air ? 2 : -1;
    this._addOp(a, b, d); this._addOp(b, a, d);
    const winner = f.winner;
    this.event('fight', { a, b, winner });
    this.lastFightAt = Date.now();
    this.lastFight = { a, b, at: this.lastFightAt, air };
    const g = this.game;
    const mem = g._npcMemory?.();
    if (mem) {
      const put = (id, text) => { mem[id] = [...(mem[id] || []), text.slice(0, 90)].slice(-8); };
      const loser = winner === a ? b : a;
      put(a, `brawled with ${NAME[b]}, ${winner === a ? 'won' : 'lost'}, ${air ? 'then made up' : 'still holds a grudge'}`);
      put(b, `brawled with ${NAME[a]}, ${winner === b ? 'won' : 'lost'}, ${air ? 'then made up' : 'still holds a grudge'}`);
      put('magda', `broke up a brawl between ${NAME[a]} and ${NAME[b]}`);
      if (loser === 'drunk') put('drunk', 'is nursing a bruised jaw');
    }
    if (f.byPlayer) {
      this._addOp(a, 'player', 2); this._addOp(b, 'player', 2); this._addOp('magda', 'player', 1);
      g._npcWitness?.(`broke up the brawl between ${NAME[a]} and ${NAME[b]}`);
    } else g.requestSave?.();
  }

  _endFight(abort) {
    const f = this.fight;
    this.fight = null;
    if (!f) return;
    for (const [pm, o] of [[f.pa, f.orig.a], [f.pb, f.orig.b]]) {
      pm._brawling = false;
      if (pm.mesh) {
        this._place(pm, o.x, o.z, o.y);
        pm.mesh.rotation.z = 0;
      }
      pm.lookTo = null;
    }
    if (abort && !f.resolved) { /* nothing to settle: the room just drifted apart */ }
    this._feudT = 0;
    this.game.requestSave?.();
  }

  // ---------------- break it up (interact) ----------------
  fightCandidate() {
    const f = this.fight;
    if (!f || f.phase === 'break' || f.phase === 'return') return null;
    const g = this.game;
    if (!g.inTavern || g.inUpstairs) return null;
    const p = g.player.pos;
    const d = Math.min(Math.hypot(f.pa.x - p.x, f.pa.z - p.z), Math.hypot(f.pb.x - p.x, f.pb.z - p.z));
    if (d > 5) return null;
    return { label: 'Break it up', icon: '✋', action: () => this.breakUp() };
  }

  breakUp() {
    const f = this.fight;
    if (!f || f.phase === 'break' || f.phase === 'return') return false;
    f.byPlayer = true;
    this._enterBreak(f);
    return true;
  }
}
