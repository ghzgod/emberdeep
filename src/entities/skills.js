// Mastery tree: points accrue ~1 per 3 levels plus a +2 bonus every 10th
// level (see Player.masteryEarned). Nine nodes × five ranks = 45 to master —
// reachable only deep into the level cap, never a mid-game formality.
export const SKILLS = [
  { id: 'brutality', name: 'Brutality', icon: '🗡️', branch: 'Offense', per: '+4% damage', max: 5 },
  { id: 'precision', name: 'Precision', icon: '🎯', branch: 'Offense', per: '+2% crit chance', max: 5 },
  { id: 'celerity', name: 'Celerity', icon: '⏱️', branch: 'Offense', per: '-3% ability cooldowns', max: 5 },
  { id: 'vitality', name: 'Vitality', icon: '❤️', branch: 'Defense', per: '+6% max health', max: 5 },
  { id: 'ironhide', name: 'Ironhide', icon: '🛡️', branch: 'Defense', per: '+2% armor', max: 5 },
  { id: 'swiftness', name: 'Swiftness', icon: '👟', branch: 'Defense', per: '+1% move speed', max: 5 },
  { id: 'greed', name: 'Greed', icon: '💰', branch: 'Fortune', per: '+6% gold found', max: 5 },
  { id: 'scholar', name: 'Scholar', icon: '📖', branch: 'Fortune', per: '+6% experience', max: 5 },
  { id: 'alchemy', name: 'Alchemy', icon: '⚗️', branch: 'Fortune', per: '+8% potion healing', max: 5 },
];

// ---- Ability talents ----
// Each class's four abilities (in class order) unlock a pair of mutually
// exclusive talents at levels 5/10/15/20. They change HOW the ability behaves
// (see the exec() branches in classes.js and the dash/whirl hooks in
// player.js). Picking is free and does NOT spend mastery points (that pool
// already funds 45 ranks of stat nodes); changing a standing pick is done in
// town for gold (Player.talentChangeCost). Keyed by ability id so re-slotting
// the hotbar never moves a choice.
export const TALENT_LEVELS = [5, 10, 15, 20];
export const TALENTS = {
  knight: {
    charge: [
      { id: 'charge_wake', name: 'Ember Wake', desc: 'Leaves a burning trail on the ground that scorches enemies for 3 seconds.' },
      { id: 'charge_rush', name: 'Bloodrush', desc: 'Killing an enemy with the charge resets its cooldown.' },
    ],
    shield_block: [
      { id: 'bulwark_bash', name: 'Shield Bash', desc: 'Slam enemies around you for damage, knocking them back and stunning them for 1.6s.' },
      { id: 'bulwark_retort', name: 'Retribution', desc: 'While raised, every hit you take is thrown back at nearby enemies.' },
    ],
    war_cry: [
      { id: 'warcry_rally', name: 'Rallying Cry', desc: 'No stagger. Instead heal 20% max health and restore 40% of your resource.' },
      { id: 'warcry_roar', name: 'Dread Roar', desc: 'The roar reaches 8 units and stuns for 2.5s.' },
    ],
    whirlwind: [
      { id: 'whirl_vortex', name: 'Vortex', desc: 'The spin drags enemies in toward you every tick instead of pushing them away.' },
      { id: 'whirl_finale', name: 'Final Cut', desc: 'The spin ends in a huge shockwave that hurls enemies back.' },
    ],
  },
  mage: {
    fireball: [
      { id: 'fireball_split', name: 'Splitting Flame', desc: 'On impact the fireball splits into 3 smaller fireballs that fly outward.' },
      { id: 'fireball_pyre', name: 'Pyre', desc: 'On impact leaves a burning patch of ground for 4 seconds.' },
    ],
    frost_nova: [
      { id: 'frost_freeze', name: 'Deep Freeze', desc: 'Freezes enemies solid for 1.6s instead of slowing them.' },
      { id: 'frost_field', name: 'Glacial Field', desc: 'Leaves a frozen field that keeps slowing enemies for 5 seconds.' },
    ],
    blink: [
      { id: 'blink_burst', name: 'Arcane Rift', desc: 'Detonates an arcane burst at both the start and end of the blink.' },
      { id: 'blink_phase', name: 'Phase Step', desc: 'Blink farther and stay untouchable for 0.7s afterwards.' },
    ],
    arcane_storm: [
      { id: 'storm_seek', name: 'Seeking Storm', desc: 'Splits into three storms that drop on the nearest enemies.' },
      { id: 'storm_static', name: 'Static Field', desc: 'A wider, longer storm that also slows everything inside it.' },
    ],
  },
  ranger: {
    multishot: [
      { id: 'multi_lance', name: 'Piercing Lance', desc: 'One heavy arrow that punches through up to 5 enemies.' },
      { id: 'multi_blast', name: 'Explosive Volley', desc: 'The centre arrow explodes on impact.' },
    ],
    dodge_roll: [
      { id: 'roll_smoke', name: 'Smoke Roll', desc: 'Drops a smoke cloud where you started that slows enemies.' },
      { id: 'roll_snap', name: 'Snapshot', desc: 'Fire a three-arrow burst at your aim as you roll away.' },
    ],
    poison_trap: [
      { id: 'trap_triple', name: 'Trap Line', desc: 'Plants three smaller traps in a spread.' },
      { id: 'trap_flask', name: 'Poison Flask', desc: 'Throw a flask at the cursor that bursts at once, no arming.' },
    ],
    rain_arrows: [
      { id: 'rain_marked', name: 'Marked Barrage', desc: 'Calls the barrage down at your cursor, wider and harder-hitting.' },
      { id: 'rain_suppress', name: 'Suppressing Fire', desc: 'Starts almost at once around you and slows everything it hits.' },
    ],
  },
};
