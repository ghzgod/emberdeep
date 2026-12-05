// Notice-board bounties (TODO 1020). Pure data and rules: game.js owns the
// state (saved per hero slot), calls bump() from its existing chokepoints
// (killEnemy, floor entry, floor-event state changes) and pays out.
//
// State shape (blankBounties): { offers: [bounty], active: [bounty], offerReach, done }
// bounty: { id, kind, type, lo, hi, goal, n, base, title, text, gold, xp }
//   kind 'kill'  slay `goal` of enemy `type` while on floors lo..hi
//        'elite' slay `goal` elites while on floors lo..hi
//        'clear' fully clear floor lo (== hi)
//        'event' open a `type` ('vault' | 'shrine') on floors lo..hi
//        'reach' descend `goal` floors past `base` (target floor is hi)

export const MAX_OFFERS = 3;
export const MAX_ACTIVE = 2;

const KINDS = ['kill', 'elite', 'clear', 'event', 'reach'];
const EVENT_TYPES = ['vault', 'shrine'];
// first floor each enemy type roams (mirrors pickEnemyType in dungeon.js)
const ENEMY_FROM = { skeleton: 1, spider: 2, imp: 3, golem: 5, ghoul: 12, witch: 15, warlock: 22, ghost: 25, demon: 30 };
const ENEMY_PLURAL = {
  skeleton: 'Skeletons', spider: 'Cave Spiders', imp: 'Imps', golem: 'Stone Golems', ghost: 'Wraiths',
  ghoul: 'Ghouls', witch: 'Witches', warlock: 'Warlocks', demon: 'Demons',
};

export function blankBounties() {
  return { offers: [], active: [], offerReach: 0, done: 0 };
}

const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const floorsText = (lo, hi) => (lo === hi ? `floor ${lo}` : `floors ${lo} to ${hi}`);

let _seq = 0;
const newId = () => `b${Date.now().toString(36)}${(_seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

function rewards(kind, floor, goal, steps = 1) {
  const gold0 = 30 + 14 * floor, xp0 = 50 + 26 * floor;
  const mult = kind === 'kill' ? 0.9 + goal / 40
    : kind === 'elite' ? 1.3 + 0.4 * (goal - 1)
    : kind === 'clear' ? 1.6
    : kind === 'event' ? 1.2
    : 1 + 0.2 * steps;
  return { gold: Math.round(gold0 * mult), xp: Math.round(xp0 * mult) };
}

export function rewardText(b) {
  return `${b.xp} XP · ${b.gold} gold`;
}

// One fresh offer, or null when this kind has nothing valid right now.
function makeOffer(kind, reach, cleared, maxFloor, taken) {
  let b;
  if (kind === 'kill') {
    const hi = Math.max(1, reach - rint(0, 2));
    const lo = Math.max(1, hi - rint(2, 3));
    const pool = Object.keys(ENEMY_FROM).filter((t) => ENEMY_FROM[t] <= hi && !taken.has('kill:' + t));
    if (!pool.length) return null;
    const type = pool[Math.floor(Math.random() * pool.length)];
    const goal = rint(10, 18);
    const r = rewards('kill', Math.round((lo + hi) / 2), goal);
    b = { kind, type, lo, hi, goal, title: `Cull the ${ENEMY_PLURAL[type]}`, text: `Slay ${goal} ${ENEMY_PLURAL[type]} on ${floorsText(lo, hi)}.`, ...r };
  } else if (kind === 'elite') {
    if (taken.has('elite:')) return null;
    const hi = Math.max(1, reach - rint(0, 1));
    const lo = Math.max(1, hi - rint(1, 3));
    const goal = hi >= 10 ? 2 : 1;
    const r = rewards('elite', Math.round((lo + hi) / 2), goal);
    b = { kind, type: '', lo, hi, goal, title: 'Crowned Heads', text: `Slay ${goal === 1 ? 'an elite' : `${goal} elites`} on ${floorsText(lo, hi)}.`, ...r };
  } else if (kind === 'clear') {
    const cand = [];
    for (let f = Math.max(1, reach - 4); f <= Math.min(reach, maxFloor); f++) if (!cleared[f] && !taken.has('clear:' + f)) cand.push(f);
    if (!cand.length) return null;
    const f = cand[Math.floor(Math.random() * cand.length)];
    const r = rewards('clear', f, 1);
    b = { kind, type: '', lo: f, hi: f, goal: 1, title: `Clear Floor ${f}`, text: `Cut down every fiend on floor ${f}.`, ...r };
  } else if (kind === 'event') {
    const pool = EVENT_TYPES.filter((t) => !taken.has('event:' + t));
    if (!pool.length) return null;
    const type = pool[Math.floor(Math.random() * pool.length)];
    // Not every floor rolls an event, so the bounty runs open-ended from a
    // floor the hero can reach: any shrine or vault at that depth or deeper.
    const lo = Math.max(1, reach - rint(2, 4));
    const hi = maxFloor;
    const r = rewards('event', Math.max(lo, reach), 1);
    b = {
      kind, type, lo, hi, goal: 1,
      title: type === 'vault' ? 'Crack a Vault' : 'Kneel at a Shrine',
      text: type === 'vault' ? `Open a sealed vault on floor ${lo} or deeper.` : `Use a shrine on floor ${lo} or deeper.`,
      ...r,
    };
  } else { // reach
    if (reach >= maxFloor || taken.has('reach:')) return null;
    const steps = rint(1, Math.min(3, maxFloor - reach));
    const y = reach + steps;
    const r = rewards('reach', y, steps, steps);
    b = { kind, type: '', lo: reach + 1, hi: y, goal: steps, base: reach, title: `Descend to Floor ${y}`, text: `Reach floor ${y}.`, ...r };
  }
  b.id = newId();
  b.n = 0;
  b.base = b.base || 0;
  return b;
}

const keyOf = (b) => `${b.kind}:${b.kind === 'clear' ? b.lo : b.type}`;

// Refill the board to MAX_OFFERS. Offers built for an older reach, or whose
// premise went stale (the floor got cleared), are dropped and rolled again.
export function topUpOffers(bs, reach, cleared, maxFloor) {
  if (bs.offerReach !== reach) bs.offers = [];
  bs.offers = bs.offers.filter((o) => !(o.kind === 'clear' && cleared[o.lo]));
  bs.offerReach = reach;
  const taken = new Set([...bs.active, ...bs.offers].map(keyOf));
  const order = ['kill', 'elite', 'clear', 'event', 'reach', 'kill'];
  for (let i = 0; bs.offers.length < MAX_OFFERS && i < 24; i++) {
    const kind = i < order.length ? order[(i + bs.offers.length) % order.length] : KINDS[rint(0, KINDS.length - 1)];
    const o = makeOffer(kind, reach, cleared, maxFloor, taken);
    if (o) { bs.offers.push(o); taken.add(keyOf(o)); }
  }
  return bs;
}

// Progress an active bounty set. ctx: { what: 'kill'|'clear'|'event'|'reach',
// floor, typeId, elite, type }. Finished bounties leave `active` and are
// returned so the caller can pay them out.
export function bump(bs, ctx) {
  const finished = [];
  for (const b of bs.active) {
    let hit = false;
    if (ctx.what === 'kill') {
      if (ctx.floor >= b.lo && ctx.floor <= b.hi) {
        if (b.kind === 'kill' && b.type === ctx.typeId) { b.n++; hit = true; }
        else if (b.kind === 'elite' && ctx.elite) { b.n++; hit = true; }
      }
    } else if (ctx.what === 'clear') {
      if (b.kind === 'clear' && b.lo === ctx.floor) { b.n = b.goal; hit = true; }
    } else if (ctx.what === 'event') {
      if (b.kind === 'event' && b.type === ctx.type && ctx.floor >= b.lo && ctx.floor <= b.hi) { b.n++; hit = true; }
    } else if (ctx.what === 'reach') {
      if (b.kind === 'reach') {
        const steps = Math.min(b.goal, Math.max(0, ctx.floor - b.base));
        if (steps > b.n) { b.n = steps; hit = true; }
      }
    }
    if (hit && b.n >= b.goal) finished.push(b);
  }
  if (finished.length) {
    bs.active = bs.active.filter((b) => !finished.includes(b));
    bs.done += finished.length;
  }
  return finished;
}

// ---- save sanitizer: a hand-edited slot can only ever supply bounded,
// well-typed bounties. Old saves have none and load as a blank board. ----
const cleanText = (v, max) => String(v ?? '').replace(/[<>&"]/g, '').slice(0, max);
const cleanNum = (v, lo, hi, d = 0) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

function cleanBounty(raw, maxFloor) {
  if (!raw || typeof raw !== 'object' || !KINDS.includes(raw.kind)) return null;
  const type = cleanText(raw.type, 16);
  if (raw.kind === 'kill' && !ENEMY_FROM[type]) return null;
  if (raw.kind === 'event' && !EVENT_TYPES.includes(type)) return null;
  const lo = cleanNum(raw.lo, 1, maxFloor, 1);
  const hi = cleanNum(raw.hi, lo, maxFloor, lo);
  const goal = cleanNum(raw.goal, 1, 99, 1);
  const title = cleanText(raw.title, 40), text = cleanText(raw.text, 120);
  if (!title || !text) return null;
  return {
    id: cleanText(raw.id, 24) || newId(), kind: raw.kind, type: raw.kind === 'kill' || raw.kind === 'event' ? type : '',
    lo, hi, goal, n: cleanNum(raw.n, 0, goal - 1, 0), base: cleanNum(raw.base, 0, maxFloor, 0),
    title, text, gold: cleanNum(raw.gold, 0, 1e6), xp: cleanNum(raw.xp, 0, 1e6),
  };
}

export function cleanBounties(raw, maxFloor) {
  const out = blankBounties();
  if (!raw || typeof raw !== 'object') return out;
  const list = (a, cap) => (Array.isArray(a) ? a.slice(0, cap).map((b) => cleanBounty(b, maxFloor)).filter(Boolean) : []);
  out.active = list(raw.active, MAX_ACTIVE);
  out.offers = list(raw.offers, MAX_OFFERS);
  out.offerReach = cleanNum(raw.offerReach, 0, maxFloor, 0);
  out.done = cleanNum(raw.done, 0, 1e6);
  return out;
}
