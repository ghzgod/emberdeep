// Achievement catalogue (TODO 1022). Pure data plus small helpers; game.js owns
// the account store and fires unlocks from existing chokepoints.
//
// Two kinds of entry:
//   counter: { key, goal }  unlocks when account.prog[key] reaches goal
//   flag:    no key         unlocked directly by game.achUnlock(id)
// Counters live account-wide in account.prog (see save.js cleanAccount).
import { TALENTS } from '../entities/skills.js';
import { CLASSES } from '../entities/classes.js';

export const ACH_CATS = [
  ['combat', 'Combat'],
  ['exploration', 'Exploration'],
  ['collection', 'Collection'],
  ['mastery', 'Mastery'],
];

// every talent choice across every class (for "use every talent choice")
export const TALENT_IDS = [];
for (const cls of Object.values(TALENTS)) {
  for (const choices of Object.values(cls)) for (const c of choices) TALENT_IDS.push(c.id);
}
export const CLASS_IDS = Object.keys(CLASSES);
export const CLASS_GOAL_LEVEL = 20;

export const ACHIEVEMENTS = [
  // combat
  { id: 'first_blood', cat: 'combat', name: 'First Blood', hint: 'Slay any monster.', key: 'kills', goal: 1 },
  { id: 'hundred_strong', cat: 'combat', name: 'Hundred Strong', hint: 'Slay 100 monsters.', key: 'kills', goal: 100 },
  { id: 'thousand_strong', cat: 'combat', name: 'Thousand Strong', hint: 'Slay 1000 monsters.', key: 'kills', goal: 1000 },
  { id: 'first_elite', cat: 'combat', name: 'Crowned Head', hint: 'Slay your first elite.', key: 'elites', goal: 1 },
  { id: 'elite_hunter', cat: 'combat', name: 'Elite Hunter', hint: 'Slay 25 elites.', key: 'elites', goal: 25 },
  { id: 'lord_slayer', cat: 'combat', name: 'Lord Slayer', hint: 'Clear an act by slaying its lord.', key: 'acts', goal: 1 },
  { id: 'all_acts', cat: 'combat', name: 'Throne Breaker', hint: 'Clear all five acts.', key: 'acts', goal: 5 },
  { id: 'humbled', cat: 'combat', name: 'Humbled', hint: 'Die 10 times.', key: 'deaths', goal: 10 },
  // exploration
  { id: 'depth_10', cat: 'exploration', name: 'Into the Deep', hint: 'Reach floor 10.', key: 'deepest', goal: 10 },
  { id: 'depth_25', cat: 'exploration', name: 'Halfway Down', hint: 'Reach floor 25.', key: 'deepest', goal: 25 },
  { id: 'depth_50', cat: 'exploration', name: 'Abyss Walker', hint: 'Reach floor 50.', key: 'deepest', goal: 50 },
  { id: 'secrets_10', cat: 'exploration', name: 'Wall Knocker', hint: 'Open 10 secret rooms.', key: 'secrets', goal: 10 },
  { id: 'vault_open', cat: 'exploration', name: 'Locksmith', hint: 'Open a vault.', key: 'vaults', goal: 1 },
  { id: 'shrine_use', cat: 'exploration', name: 'Devout', hint: 'Kneel at a shrine.', key: 'shrines', goal: 1 },
  { id: 'trap_win', cat: 'exploration', name: 'Trial by Fire', hint: 'Win a trap room.', key: 'traps', goal: 1 },
  { id: 'trap_dry', cat: 'exploration', name: 'Steady Hands', hint: 'Win a trap room without drinking a potion.' },
  // collection
  { id: 'legend_found', cat: 'collection', name: 'Legend Found', hint: 'Find a legendary item.' },
  { id: 'set_done', cat: 'collection', name: 'Full Regalia', hint: 'Wear every piece of an item set.' },
  { id: 'gold_10k', cat: 'collection', name: 'Gold Hoarder', hint: 'Earn 10000 gold.', key: 'gold', goal: 10000 },
  { id: 'stash_first', cat: 'collection', name: 'Shared Burden', hint: 'Put an item in the shared stash.' },
  // mastery
  { id: 'level_20', cat: 'mastery', name: 'Seasoned', hint: 'Bring any hero to level 20.', key: 'level', goal: CLASS_GOAL_LEVEL },
  { id: 'all_classes', cat: 'mastery', name: 'Every Path', hint: 'Bring each class to level 20.', key: 'classes20', goal: CLASS_IDS.length },
  { id: 'all_talents', cat: 'mastery', name: 'Every Choice', hint: 'Use every talent choice.', key: 'talents', goal: TALENT_IDS.length },
  { id: 'bounty_5', cat: 'mastery', name: 'Bounty Hunter', hint: 'Complete 5 bounties.', key: 'bounties', goal: 5 },
];

export const ACH_BY_ID = {};
export const ACH_BY_KEY = {};
for (const a of ACHIEVEMENTS) {
  ACH_BY_ID[a.id] = a;
  if (a.key) (ACH_BY_KEY[a.key] ||= []).push(a);
}
export const ACH_IDS = ACHIEVEMENTS.map((a) => a.id);

// { cur, goal } for a counter achievement, null for a flag.
export function achProgress(a, prog) {
  if (!a.key) return null;
  return { cur: Math.min(a.goal, Math.floor(prog[a.key] || 0)), goal: a.goal };
}
