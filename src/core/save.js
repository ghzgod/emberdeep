// localStorage persistence: multiple save slots + settings.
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
