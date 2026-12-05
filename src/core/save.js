// localStorage persistence: multiple save slots + settings + account data.
import { ACH_IDS, CLASS_IDS, TALENT_IDS } from './achievements.js';
const SLOTS_KEY = 'emberdeep-saves-v2';
const LEGACY_KEY = 'emberdeep-save-v1';
const SETTINGS_KEY = 'emberdeep-settings-v1';
const MAX_SLOTS = 8;
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
const EXPORT_VERSION = 1;

// Per-run and lifetime counters (TODO 1018). One key list drives blank,
// clean and merge so old saves (no stats) load as zeros and a hand-edited
// file can only ever supply finite, non-negative, capped numbers.
export const STAT_KEYS = ['time', 'floors', 'kills', 'elites', 'dealt', 'taken', 'gold', 'potions', 'deepest'];
export function blankStats() {
  const o = { runs: 0 };
  for (const k of STAT_KEYS) o[k] = 0;
  return o;
}
export function cleanStats(raw) {
  const o = blankStats();
  if (!raw || typeof raw !== 'object') return o;
  for (const k of [...STAT_KEYS, 'runs']) {
    const n = Number(raw[k]);
    if (Number.isFinite(n) && n > 0) o[k] = Math.min(n, 1e12);
  }
  return o;
}
const KILLER_KINDS = ['melee', 'ranged', 'blast'];
export function cleanKiller(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').replace(/[<>&"]/g, '').slice(0, 40);
  const dmg = Math.round(Number(raw.dmg));
  if (!name || !Number.isFinite(dmg) || dmg < 0) return null;
  return { name, dmg: Math.min(dmg, 1e9), kind: KILLER_KINDS.includes(raw.kind) ? raw.kind : 'melee' };
}

// ---- account data (TODO 1022/1023): achievements, account counters and the
// shared stash. Lives beside the slots under its own key, never inside one.
// Versioned: cleanAccount is also the migration (a missing key, an old shape
// or a future version all load as clean, bounded data; unknown fields drop).
const ACCOUNT_KEY = 'emberdeep-account-v1';
export const ACCOUNT_VERSION = 1;
export const STASH_SLOTS = 12;
const PROG_KEYS = ['kills', 'elites', 'acts', 'deaths', 'deepest', 'secrets', 'vaults', 'shrines', 'traps', 'gold', 'level', 'bounties'];

export function blankAccount() {
  return { v: ACCOUNT_VERSION, ach: {}, prog: {}, classMax: {}, talents: {}, stash: new Array(STASH_SLOTS).fill(null) };
}
export function cleanAccount(raw) {
  const o = blankAccount();
  if (!raw || typeof raw !== 'object') return o;
  const num = (v, max) => { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0; };
  if (raw.ach && typeof raw.ach === 'object') {
    for (const id of ACH_IDS) { const t = num(raw.ach[id], 8.64e15); if (t) o.ach[id] = t; }
  }
  if (raw.prog && typeof raw.prog === 'object') {
    for (const k of PROG_KEYS) { const n = num(raw.prog[k], 1e12); if (n) o.prog[k] = n; }
  }
  if (raw.classMax && typeof raw.classMax === 'object') {
    for (const c of CLASS_IDS) { const n = num(raw.classMax[c], 999); if (n) o.classMax[c] = n; }
  }
  if (raw.talents && typeof raw.talents === 'object') {
    for (const id of TALENT_IDS) if (raw.talents[id]) o.talents[id] = 1;
  }
  // stash entries are kept as plain objects here; game.js runs them through
  // the hero-import sanitizer before they can reach a pack
  if (Array.isArray(raw.stash)) {
    raw.stash.slice(0, STASH_SLOTS).forEach((it, i) => {
      if (it && typeof it === 'object' && !Array.isArray(it)) o.stash[i] = it;
    });
  }
  return o;
}

function readSlots() {
  try {
    const raw = localStorage.getItem(SLOTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeSlots(slots) {
  try {
    localStorage.setItem(SLOTS_KEY, JSON.stringify(slots));
  } catch (err) {
    console.warn('Failed to write saves.', err);
  }
}

export const SaveManager = {
  // One-time migration of the old single-save format into slot form.
  migrate() {
    try {
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (!legacy) return;
      const data = JSON.parse(legacy);
      const slots = readSlots();
      slots.push({ id: 'slot-' + Date.now().toString(36), updatedAt: Date.now(), data });
      writeSlots(slots);
      localStorage.removeItem(LEGACY_KEY);
    } catch {
      localStorage.removeItem(LEGACY_KEY);
    }
  },

  listSaves() {
    // newest first
    return readSlots().sort((a, b) => b.updatedAt - a.updatedAt);
  },

  hasSave() {
    return readSlots().length > 0;
  },

  newSlotId() {
    return 'slot-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  },

  canCreate() {
    return readSlots().length < MAX_SLOTS;
  },

  loadSlot(id) {
    return readSlots().find((s) => s.id === id)?.data ?? null;
  },

  saveSlot(id, data) {
    const slots = readSlots();
    const existing = slots.find((s) => s.id === id);
    if (existing) {
      existing.data = data;
      existing.updatedAt = Date.now();
    } else {
      slots.push({ id, updatedAt: Date.now(), data });
    }
    writeSlots(slots);
  },

  deleteSlot(id) {
    writeSlots(readSlots().filter((s) => s.id !== id));
  },

  // ---- hero export / import (TODO 1018) ----
  // Wrap one slot's data for download. Import never trusts the slot id:
  // import always mints a fresh id unless the user confirms a replace.
  exportEnvelope(slot) {
    return { game: 'emberdeep', version: EXPORT_VERSION, exportedAt: new Date().toISOString(), slotId: slot.id, data: slot.data };
  },

  // Strict, side-effect-free parse. Returns { ok:true, slotId, data } with
  // only the shape checked (the caller still runs the player through the
  // game's own sanitizer), or { ok:false, error }.
  parseImport(text) {
    if (typeof text !== 'string' || text.length > IMPORT_MAX_BYTES) return { ok: false, error: 'That file is too large (2 MB max).' };
    let env;
    try { env = JSON.parse(text); } catch { return { ok: false, error: 'That file is not valid JSON.' }; }
    const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
    if (!isObj(env) || env.game !== 'emberdeep') return { ok: false, error: 'That is not an Emberdeep hero file.' };
    if (env.version !== EXPORT_VERSION) return { ok: false, error: 'That hero file is from an unsupported version.' };
    const d = env.data;
    if (!isObj(d) || !isObj(d.player) || typeof d.player.classId !== 'string') return { ok: false, error: 'That hero file is missing its hero data.' };
    if (d.player.inventory !== undefined && !Array.isArray(d.player.inventory)) return { ok: false, error: 'That hero file has a damaged inventory.' };
    if (isObj(d.player.equipped) === false && d.player.equipped !== undefined) return { ok: false, error: 'That hero file has damaged gear.' };
    const slotId = typeof env.slotId === 'string' ? env.slotId.slice(0, 40) : '';
    return { ok: true, slotId, data: d };
  },

  loadAccount() {
    try {
      const raw = localStorage.getItem(ACCOUNT_KEY);
      return cleanAccount(raw ? JSON.parse(raw) : null);
    } catch { return blankAccount(); }
  },

  saveAccount(acc) {
    try {
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify(acc));
    } catch (err) {
      console.warn('Failed to write account data.', err);
    }
  },

  loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  },

  saveSettings(settings) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch { /* ignore */ }
  },
};
