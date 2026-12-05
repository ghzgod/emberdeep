// Account-level meta progression (TODO 1023): the shared stash and the
// unlocks earned from achievements. Pure data; the account itself is stored
// beside the save slots (save.js) and moved around by game.js.

export const STASH_BASE = 8;   // two rows of four
export const STASH_ROW = 4;
export const STASH_MAX = 12;   // storage always reserves the largest size
export const ACCOUNT_TITLE = 'Emberbound';

export const ACCOUNT_UNLOCKS = [
  { at: 5, id: 'stash_row', name: 'Deeper Stash', desc: '+4 shared stash slots.' },
  { at: 10, id: 'starter_potion', name: 'Starting Potion', desc: 'New heroes begin with one extra potion.' },
  { at: 20, id: 'title', name: `Title: ${ACCOUNT_TITLE}`, desc: 'A cosmetic title shown in your quest log.' },
];

export function hasUnlock(count, id) {
  const u = ACCOUNT_UNLOCKS.find((x) => x.id === id);
  return !!u && count >= u.at;
}

export function stashCapacity(count) {
  return Math.min(STASH_MAX, STASH_BASE + (hasUnlock(count, 'stash_row') ? STASH_ROW : 0));
}
