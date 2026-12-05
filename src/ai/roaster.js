import { learner } from './learner.js';
import { net } from '../net/net.js';
import { AUTOMATION_MUTED } from '../core/audio.js';
import { CLASSES as CLASSES_BY_NAME } from '../entities/classes.js';

// Elite enemies read your playstyle and ROAST you for it, out loud.
// Behavior detection combines live combat telemetry with the TensorFlow.js
// movement predictor (a big predicted displacement away from the elite = a
// runner). Speech uses the browser's speech-synthesis voices, cast per enemy:
// deep male voices for golems/skeletons, higher/female voices for the
// Broodmother's spiders and cackling imps.

const LINES = {
  intro: [
    'Fresh meat wanders into my hall.',
    'Another {name} for my collection.',
    'Little {name}, you reek of fear.',
    '{name}, the stairs are MINE.',
  ],
  flee: [
    'Running already, {name}? The exit is sealed, coward.',
    'Look at those little legs go! Pathetic.',
    'You run like the last {name} I ate.',
    'Flee all you like. I already know where you are going.',
    '{name}, cardio will not save you.',
  ],
  hide: [
    '{name}, I see you skulking behind that wall.',
    'Hiding? In MY room? Adorable.',
    'Come out, come out. The floor already told me where you stand.',
    'Is the brave {name} playing hide and seek?',
  ],
  idle: [
    'Standing still, {name}? Bold strategy.',
    'Did you fall asleep, {name}? I can fix that. Permanently.',
    'Statues die too, you know.',
  ],
  chug: [
    'Another potion, {name}?! Leave some for the alchemist.',
    'Drink up, {name}. You will bleed it right back out.',
    '{name}, the bottle will not love you back.',
  ],
  kite: [
    '{name}, poke and run, poke and run. Fight me properly!',
    'All that dancing and barely a scratch on me.',
    '{name}, you fight like a nervous chicken.',
  ],
  lowhp: [
    '{name}, I hear your heartbeat stuttering.',
    'One more hit, {name}. Just one.',
    'You are leaking, {name}. Everywhere.',
  ],
  duo: [
    'TWO of you? Good. I was still hungry.',
    'Bring your whole party. Bring a healer. Bring a priest for the funeral.',
    'Which of you dies first? I am flexible.',
    'A {name} AND a {name2}? The {name2} dies first. Nothing personal.',
  ],
  playerDeath: [
    'And STAY down.',
    'Was that it? Truly?',
    '{name}, tell the town I said hello.',
  ],
  generic: [
    'My grandmother swings harder, and she is a skeleton.',
    'Is this the hero the depths were warned about?',
    '{name}, is that your hardest swing? Yawn.',
  ],
  ability: [
    '{name}, your precious {ability} will not save you.',
    'Oh no. Not {ability}. Anything but {ability}. I am so scared.',
    '{name}, I have eaten heroes who used {ability} better than you.',
    'Spamming {ability} again, {name}? Predictable.',
  ],
};

// Foul one-time greetings the moment the player first approaches a mob LEADER
// (elite / miniboss / boss). The name always leads — never a trailing pause.
const GREETINGS = [
  '{name}. I have been picking the last hero out of my teeth. You will taste better.',
  'Ah, {name} — fresh meat and half a brain. My favorite.',
  '{name}, you reek of the surface. Hold still, I will fix that. Permanently.',
  '{name}! Come closer. It only hurts until you stop breathing.',
  '{name}, the floor already knows your name. Soon it wears your face.',
  '{name} — running would be the clever move. You will not, of course.',
  '{name}, so the little morsel finally waddles into my hall.',
  '{name}, kneel or bleed. I am flexible. You are not.',
];

// Voice casting per enemy type. `kokoro` picks the neural voice when the
// Kokoro engine is enabled; pitch/rate shape the Web Speech fallback.
// Every speaking character gets a UNIQUE voice: distinct kokoro ids for the
// neural engine, and distinct system-voice indexes (vi) + pitch/rate shaping
// for the Web Speech fallback.
const VOICE_CAST = {
  skeleton: { female: false, vi: 0, pitch: 0.5, rate: 0.92, kokoro: 'bm_lewis', kSpeed: 0.92 },
  golem: { female: false, vi: 1, pitch: 0.25, rate: 0.78, kokoro: 'am_onyx', kSpeed: 0.8 },
  imp: { female: true, vi: 0, pitch: 1.6, rate: 1.18, kokoro: 'af_nicole', kSpeed: 1.15 },
  spider: { female: true, vi: 1, pitch: 1.35, rate: 1.05, kokoro: 'af_sky', kSpeed: 1.05 },
};

// Per-boss voices + personalities. Every act lord (and the Dungeon Lord) speaks
// through the shared golem cast by default because Boss extends Enemy('golem');
// these give each a DISTINCT voice (pitch/rate/gender + neural id) and a small
// personality line bank so they feel like different characters. Keyed by the
// boss's `act` (1..5), matching ACT_BOSSES in enemies.js.
const BOSS_CAST = {
  1: { female: false, vi: 2, pitch: 0.4,  rate: 0.82, kokoro: 'am_michael', kSpeed: 0.85 }, // Gravewarden Malruk — grim, grave
  2: { female: true,  vi: 2, pitch: 1.25, rate: 1.0,  kokoro: 'af_bella',   kSpeed: 1.0 },  // Broodqueen Sszarra — hissing, regal
  3: { female: false, vi: 3, pitch: 0.7,  rate: 1.05, kokoro: 'am_adam',    kSpeed: 1.05 }, // Pyrarch Vexmal — fiery, manic
  4: { female: false, vi: 1, pitch: 0.2,  rate: 0.7,  kokoro: 'am_onyx',    kSpeed: 0.72 }, // Obsidian Colossus — vast, slow
  5: { female: false, vi: 4, pitch: 0.32, rate: 0.8,  kokoro: 'bm_george',  kSpeed: 0.9 },  // The Dungeon Lord (final-act dragon) — cold, sovereign, demonic
};

const BOSS_LINES = {
  1: [
    '{name}. The grave I dug was meant for you.',
    'My skeletons rise faster than you fall, {name}.',
    'Kneel in the dirt where you belong.',
  ],
  2: [
    'My children are already spinning your shroud, {name}.',
    'Struggle, little fly. The web only tightens.',
    'I have laid ten thousand eggs. You will feed but a few.',
  ],
  3: [
    'BURN, {name}! Everything burns in the end!',
    'You bring steel to my forge? How thoughtful.',
    'Ash and cinder. That is all you will leave behind.',
  ],
  4: [
    'You. Are. Nothing before the mountain, {name}.',
    'Stone remembers. Stone does not forgive.',
    'I have stood since before your kind crawled. I will stand after.',
  ],
  5: [
    'You have come far, {name}. Far enough to die properly.',
    'This whole dungeon is my body. You are already inside me.',
    'Every hero before you knelt. You will simply kneel sooner.',
  ],
};

// Vendor/NPC greeting openers, in-voice, first-meeting vs "welcome back".
// The name is NEVER baked into these — composeVendorLine() weaves it in on a
// random chance so it never lands at the end of the sentence.
const VENDOR_OPENERS = {
  potions: {
    first: ['Ah, welcome in', 'Come in, come in', 'Well met, traveler', 'Oh, hello there', 'Step inside, dear', 'There you are'],
    back: ['Welcome back', 'Back again, good', 'There\'s a face I know', 'Ah, you again', 'Good to see you again'],
  },
  gear: {
    first: ['Well met', 'Come in, come in', 'Hah, a new face', 'State your business', 'Forge\'s hot, what do you need', 'Ah, a customer'],
    back: ['Back again', 'You again, good', 'Welcome back', 'Still in one piece, I see', 'Good, you\'re alive'],
  },
  mystery: {
    first: ['Ahh, a new thread in the weave', 'The cards whispered you\'d come', 'Well met, wanderer', 'Fate brings another', 'Come closer, seeker', 'The stars stir'],
    back: ['Welcome back, seeker', 'The weave brings you again', 'Ah, you return', 'Fate again, hm', 'Back for more, are we'],
  },
  barkeep: {
    first: ['Ah, welcome in', 'Well met, traveler', 'Come in, sit by the fire', 'Evening to you'],
    back: ['Welcome back', 'Good to see you again', 'Back again, eh', 'Ah, you again'],
  },
};

// Purchase callbacks: only used when the player has bought something from
// this vendor before, and only some of the time (see composeVendorLine).
const VENDOR_CALLBACKS = {
  potions: ['How did that {item} treat you?', 'Still stocking up after that {item}?', 'That {item} keep you standing, I hope?'],
  gear: ['That {item} still holding an edge?', 'Still swinging that {item}?', 'How\'s that {item} treating you out there?'],
  mystery: ['Did that {item} reveal its secrets yet?', 'Fate still smiling on that {item}?', 'That {item} worth what you paid, I trust?'],
};

const FEMALE_HINT = /female|samantha|victoria|karen|moira|tessa|fiona|kate|serena|susan|allison|ava|zira|jenny/i;
const MALE_HINT = /male|daniel|alex|fred|arthur|george|aaron|guy|david|mark|james|oliver/i;

// The browser's built-in speechSynthesis (Web Speech) has no game-tuned G2P:
// unlike Kokoro (see neuralVoice.js normalizeForTTS) it gets no normalization
// at all today, so it reads written vocalizations letter-by-letter or with
// the wrong vowel, spells out ALL-CAPS emphasis words, and stumbles on
// em-dashes/ellipses. This maps those patterns to forms system voices read
// naturally. Audited against every bank below (LINES, GREETINGS, BOSS_LINES,
// onBigHit) -- the only unpronounceables actually present today are ALL-CAPS
// emphasis words (MINE, TWO, BURN, STAY, THAT, DARE) and em-dashes in
// GREETINGS; the interjection table exists for any line added later.
const VOCALIZATIONS = [
  // hmm / mmm / mm-hmm: system voices either SPELL these ("H M M") or read our
  // old "hum" replacement as the literal verb "hum" (890: user heard the word
  // "hum"). Neither is the soft thinking/pleasure sound intended. On the
  // web-speech path drop them to a comma PAUSE instead - the caption keeps the
  // original "Mmm" text, so she still reads as murmuring, the voice just pauses.
  // (Neural/Kokoro voices don't run this filter and say "Mmm" naturally.)
  [/\bh+m+\b/gi, ','],          // hmm, hmmm, hm -> pause
  [/\bm{2,}h?m*\b/gi, ','],     // mm, mmm, mhm -> pause
  [/\bheh+\b/gi, 'heh'],        // heh, hehe -> unchanged; reads fine as a real word on tested system voices
  [/\bgr+\b/gi, 'gurr'],        // grr, grrr -> "gurr" (no vowel for the synth to grab onto otherwise)
  [/\b(?:tsk)+\b/gi, 'tisk'],   // tsk, tsktsk -> "tisk"
  [/\bpf+t+\b/gi, 'pft'],       // pfft, pft -> "pft"
  [/\bh+m+p+h*\b/gi, 'humph'],  // hmph -> "humph" (image 125: got spelled H.M.P.H.)
  [/\bsh+\b/gi, 'shush'],       // shh, shhh -> "shush" (vowel-less, same spelling risk)
];

// Web-speech-only text cleanup. Captions/subtitles always keep the original
// `text` -- only the utterance handed to speechSynthesis runs through this.
export function normalizeForSpeech(text) {
  let t = String(text || '');
  // strip *action* asides (*sighs*, *sword clangs*) entirely -- web-speech has
  // no stage-direction concept and would otherwise read the asterisks aloud
  t = t.replace(/\*[^*]+\*/g, ' ');
  for (const [re, rep] of VOCALIZATIONS) t = t.replace(re, rep);
  // em/en dashes + ellipses -> a comma pause (same fix Kokoro needs)
  t = t.replace(/\s*[—–]\s*/g, ', ').replace(/\.{2,}|…/g, ', ');
  // ALL-CAPS emphasis words -> lowercase (web-speech spells some caps out letter by letter)
  t = t.replace(/\b[A-Z]{2,}\b/g, (m) => m.toLowerCase());
  // collapse leftover whitespace / stray punctuation runs
  t = t.replace(/\s+/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/(,){2,}/g, ',');
  // murmur->pause substitutions (890) can leave orphan punctuation like ",."
  // ",-," or a leading comma - tidy those so the pause reads clean.
  t = t.replace(/,\s*[-–]\s*,/g, ',')   // ",-," -> ","
    .replace(/,\s*([.!?])/g, '$1')       // ",." -> "."
    .replace(/([.!?]),/g, '$1')          // "!," -> "!"
    .replace(/^[\s,.\-–]+/, '')          // drop leading pause/comma/period
    .replace(/\s+/g, ' ').trim();
  return t;
}

// 1038: tone-matched canned exchanges (three turns each), used by toneConvo.
const SNIPE_CONVOS = [
  ['Still nursing that same mug? Pathetic.', 'Better than nursing that sour face of yours.', 'Keep talking. See where it gets you.'],
  ['You have told that story for a year and it still is not funny.', 'At least mine has an ending. Yours is just noise.', 'Noise is all you have ever been good for.'],
  ['Do you ever stop complaining?', 'Do you ever stop breathing down my neck?', 'Only when you stop being so insufferable.'],
  ['Your boots are on my side of the table.', 'Then move your side. Not my fault you are cramped.', 'Say that again. Slower this time.'],
  ['Everyone heard what you said about me.', 'Good. Saved me repeating it.', 'One day that mouth will cost you a tooth.'],
  ['Look who thinks they are important tonight.', 'Look who cannot hold a conversation without sneering.', 'I would sneer less if you said anything worth hearing.'],
  ['I am not sitting near you tonight.', 'Suits me. The room smells better already.', 'Mind the door on your way out, then.'],
  ['You owe me for last week and we both know it.', 'I owe you nothing but a closed door.', 'Then the door can pay me, because you will not.'],
];
const FRIENDLY_CONVOS = [
  ['There you are. I saved you the good seat.', 'You are a gem. First round is mine.', 'Make it two, and we will call it even.'],
  ['That story of yours gets better every time.', 'It gets longer every time, you mean. Thank you.', 'Never change. Truly.'],
  ['Good to see a friendly face tonight.', 'Same here. Pull up closer, it is warmer.', 'Aye, this is the best spot in the house.'],
  ['You were right about the weather, as usual.', 'I am always right. It is a burden.', 'A burden I am glad to share a table with.'],
  ['Cheers. To the company, and the ale.', 'To both. And to tomorrow\'s headache.', 'Well said. Drink up.'],
  ['Thanks for yesterday. I owe you one.', 'Nonsense, that is what friends are for.', 'Then the next drink is on me, no argument.'],
  ['You always know how to cheer a room.', 'Only because you laugh at my jokes.', 'They are better than you think. Honest.'],
  ['I missed this. Just the three of us and the fire.', 'Best part of the day, if I am honest.', 'Then let us not waste it. Another round?'],
];

export class Roaster {
  constructor() {
    this.enabled = true;
    // When true, never touch Kokoro: speak through the browser's built-in
    // speechSynthesis (distinct male/female system voices per cast). Set from
    // the game's Battery Saver setting; default reflects mobile/low-memory.
    this.batterySaver = false;
    this.timer = 5;
    this.voices = [];
    this.lastCategory = null;
    // Approach-preload bookkeeping: enemy -> { text, voice, speed } for the
    // opening line we've asked neuralVoice to pre-synthesize while un-aggroed.
    // One entry per boss/elite; wiped on floor change or death (see
    // _cancelActivePreloads) so it never grows unbounded.
    this._activePreloads = new Map();
    this._preloadFloor = null;
    // The single in-flight "ellipsis -> caption" gate (see sayGated below).
    // Only one line is ever gated at a time (speaking is single-voice), so a
    // new line simply supersedes whatever gate was pending.
    this._activeGate = null;
    // 907: single-slot deferred speech so a line NEVER plays over one that is
    // actively speaking. _speaking is true from a line's audio start to its end;
    // a line triggered during that window is parked in _pending (latest wins)
    // and played when the current one ends. Safety timers guarantee it can never
    // stall if an end callback is missed.
    this._speaking = false;
    this._pending = null;
    this._pendingTimer = null;
    this._speakSafety = null;
    if ('speechSynthesis' in window) {
      const load = () => { this.voices = speechSynthesis.getVoices(); };
      load();
      speechSynthesis.onvoiceschanged = load;
    }
  }

  pickVoice(typeId) {
    const cast = VOICE_CAST[typeId] || VOICE_CAST.skeleton;
    const en = this.voices.filter((v) => v.lang.startsWith('en'));
    const pool = en.length ? en : this.voices;
    if (!pool.length) return { voice: null, ...cast };
    const gendered = pool.filter((v) => (cast.female ? FEMALE_HINT : MALE_HINT).test(v.name));
    const source = gendered.length ? gendered : pool;
    const voice = source[(cast.vi || 0) % source.length];
    return { voice, ...cast };
  }

  // anchor: optional { x, y, z } world pos of the speaker, forwarded to the
  // neural voice so a "speaking soon" bubble can float over their head.
  speak(text, typeId, anchor) {
    this.speakAs(text, this.pickVoice(typeId), anchor);
  }

  // Compose a greeting-first NPC line: opener, then (~35% chance) the
  // player's name woven in early (never trailing), then a period, then the
  // body. If the player bought something here before, the body sometimes
  // becomes a personal callback about that item instead of the plain body
  // the caller supplied. `memory` is { met, lastItem } or undefined/empty.
  composeVendorLine(type, { playerName, memory, body } = {}) {
    const pool = VENDOR_OPENERS[type] || VENDOR_OPENERS.gear;
    const opener = memory?.met
      ? pool.back[Math.floor(Math.random() * pool.back.length)]
      : pool.first[Math.floor(Math.random() * pool.first.length)];
    const nameBit = playerName && Math.random() < 0.35 ? `, ${playerName}` : '';
    const callbacks = VENDOR_CALLBACKS[type];
    let line2 = body;
    if (memory?.lastItem && callbacks && Math.random() < 0.4) {
      {
        // Grammar: plural gear nouns (Leggings, Gauntlets, Greaves...) take
        // "those/They", singular takes "that/It" - "still swinging that
        // Dragonhide Leggings?" read wrong (TODO 711). Templates are written
        // with the singular forms; swap them when the item's base noun is
        // plural. Word-boundary replaces keep 'That' at sentence starts right.
        const PLURAL_NOUN = /\b(leggings|gauntlets|gloves|greaves|tassets|faulds|fists|grips|vestments|boots|bracers)\b/i; // word-boundary, not end-anchored: names carry suffixes ('Leggings of Swiftness')
        const plural = PLURAL_NOUN.test(memory.lastItem);
        let tpl = callbacks[Math.floor(Math.random() * callbacks.length)];
        if (plural) {
          tpl = tpl
            .replace(/\bthat \{item\}/g, 'those {item}')
            .replace(/\bThat \{item\}/g, 'Those {item}')
            .replace(/\{item\} treat you/g, '{item} treat you') // verbs already number-agnostic
            .replace(/\bDid those \{item\} reveal its secrets/g, 'Did those {item} reveal their secrets')
            .replace(/\{item\} worth what you paid/g, '{item} worth what you paid')
            .replace(/\{item\} still holding an edge\?/g, '{item} still holding their edge?')
            .replace(/\{item\} keep you standing/g, '{item} keep you standing');
        }
        line2 = tpl.replaceAll('{item}', memory.lastItem);
      }
    }
    return `${opener}${nameBit}. ${line2}`;
  }

  // Speak with an explicit voice cast — vendors, narrators, anyone.
  // Prefers the neural Kokoro engine when it's loaded; Web Speech otherwise.
  // anchor: optional world pos of the speaker for the "speaking soon" bubble.
  // hooks: { onStart, onCancel } -- onStart fires the instant audible output
  // actually begins (Kokoro's AudioBufferSourceNode.start(), or the Web Speech
  // utterance's `onstart`); onCancel fires if this line will never produce
  // audio (Kokoro silently skipped mid-download, speech unavailable, etc.) so
  // the caller can drop a pending caption cleanly. Callers that don't care
  // about the exact instant can omit hooks entirely — the line still speaks.
  speakAs(text, cast, anchor, hooks = {}) {
    if (!this.enabled) { hooks.onCancel?.(); return; }
    // Battery saver: skip Kokoro completely (no heavy import, no main-thread
    // inference) and use the built-in voices, cast male vs female per `cast`.
    if (this.batterySaver) { this._speakWebSpeech(text, cast, hooks); return; }
    // Lite engine (Obsidian 738): casts tagged with a KittenTTS voice id
    // (ambient tavern chatter) synthesize on the tiny CPU model instead of
    // Kokoro - cheap enough to run while the player idles. Any failure
    // falls straight through to the normal Kokoro path below.
    if (cast.lite) {
      import('./liteVoice.js').then(async ({ liteVoice }) => {
        if (liteVoice.ready) {
          const ok = await liteVoice.speak(text, {
            voice: cast.lite, speed: cast.kSpeed || cast.rate || 1,
            volume: this.volume ?? 0.9, rate: 1, onStart: hooks.onStart,
          });
          if (ok) { hooks.onEnd?.(); return; } // caption lingers past audio (906)
        } else liteVoice.load(); // warm it for the next line
        this._speakNeural(text, cast, anchor, hooks);
      }).catch(() => this._speakNeural(text, cast, anchor, hooks));
      return;
    }
    this._speakNeural(text, cast, anchor, hooks);
  }

  _speakNeural(text, cast, anchor, hooks = {}) {
    import('./neuralVoice.js').then(async ({ neuralVoice }) => {
      if (neuralVoice.ready) {
        const ok = await neuralVoice.speak(text, { voice: cast.kokoro || 'af_heart', speed: cast.kSpeed || cast.rate || 1, anchor, rate: cast.rate || 1, onStart: hooks.onStart });
        if (ok) { hooks.onEnd?.(); return; } // the await resolves at playback end -> caption lingers (906)
      }
      // Kokoro is the only voice. While it's still downloading we stay SILENT
      // but STILL SHOW THE CAPTION (Obsidian 838: onCancel here hid the line
      // entirely, so ambient chatter flashed an ellipsis and then nothing - no
      // text, no audio). onStart shows the text bubble silently; audio returns
      // once the model finishes loading for later lines. Web Speech only if
      // Kokoro truly failed, so a broken model doesn't mute every character.
      if (neuralVoice.status === 'error') { this._speakWebSpeech(text, cast, hooks); return; }
      hooks.onStart?.();
    }).catch(() => this._speakWebSpeech(text, cast, hooks));
  }

  _speakWebSpeech(text, cast, hooks = {}) {
    if (!this.enabled || !('speechSynthesis' in window)) { hooks.onCancel?.(); return; }
    try {
      speechSynthesis.cancel(); // characters don't talk over each other
      const u = new SpeechSynthesisUtterance(normalizeForSpeech(text));
      let voice = cast.voice;
      if (!voice) {
        const en = this.voices.filter((v) => v.lang.startsWith('en'));
        const pool = en.length ? en : this.voices;
        const gendered = pool.filter((v) => (cast.female ? FEMALE_HINT : MALE_HINT).test(v.name));
        const source = gendered.length ? gendered : pool;
        voice = source[(cast.vi || 0) % source.length];
      }
      if (voice) u.voice = voice;
      u.pitch = cast.pitch ?? 1;
      u.rate = cast.rate ?? 1;
      u.volume = AUTOMATION_MUTED ? 0 : (this.volume ?? 0.9);
      // Gate the caption on the utterance actually starting to speak. Headless/
      // voiceless browsers (and some system configs) never fire `onstart`; the
      // caller's own timeout fallback (see sayGated) covers that so the line is
      // never lost.
      if (hooks.onStart) u.onstart = () => hooks.onStart();
      if (hooks.onEnd) u.onend = () => hooks.onEnd(); // caption lingers past audio (906)
      speechSynthesis.speak(u);
    } catch { hooks.onCancel?.(); }
  }

  // ---- tavern table-talk (Obsidian 718) ----
  // The three regulars hold short exchanges WITH EACH OTHER, each with a
  // fixed personality: Magda the warm, teasing innkeeper; the Tavern Patron,
  // a sharp-tongued traveling herbalist with an ear for gossip; and the
  // Tipsy Regular, a cheerfully drunk teller of tall tales. Each turn offers
  // line VARIANTS (same template-variation approach as composeVendorLine) so
  // a replayed exchange doesn't repeat verbatim. In full-AI mode the turns
  // play through each speaker's own Kokoro voice; battery saver runs the
  // same conversation trees through the gendered Web Speech voices instead.
  composeTavernConvo() {
    // 961/962: offline banter must not read as "recycled". We blend the
    // hand-authored exchanges below with a COMBINATORIAL generator (topic
    // templates x large slot banks = thousands of distinct exchanges) and
    // keep a rolling no-repeat memory of recent opening lines, so the room
    // almost never repeats itself without ever touching the LLM.
    this._recentBanter = this._recentBanter || [];
    const seen = (convo) => this._recentBanter.includes(convo[0].text);
    let convo = null;
    for (let tries = 0; tries < 5; tries++) {
      const cand = Math.random() < 0.7 ? this._genTavernConvo() : this._cannedTavernConvo();
      if (!seen(cand)) { convo = cand; break; }
      convo = cand; // fall back to the last candidate if all recent
    }
    this._recentBanter.push(convo[0].text);
    if (this._recentBanter.length > 40) this._recentBanter.shift();
    return convo;
  }

  // 961/977: procedural table-talk. Each topic is a 3-turn template whose
  // slots are filled from shared banks (creatures, places, townsfolk, goods,
  // drinks...). Even one topic spans thousands of natural combinations, so
  // the regulars gossip about fresh rumours every visit instead of a fixed
  // loop. This is the SEATED regulars (drunk=Bram, a man; patron=the Tavern
  // Patron, a woman; rosalind, a woman) talking to EACH OTHER - Magda the
  // barkeep isn't at their table, so she's never a speaker or addressee here
  // (she has her own serve-line system for when she IS present).
  _genTavernConvo() {
    const P = (a) => a[Math.floor(Math.random() * a.length)];
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    const CREAT = [
      { p: 'imps', s: 'an imp' }, { p: 'goblins', s: 'a goblin' }, { p: 'kobolds', s: 'a kobold' },
      { p: 'gnolls', s: 'a gnoll' }, { p: 'bog-hags', s: 'a bog-hag' }, { p: 'cave-bats', s: 'a cave-bat' },
      { p: 'wraiths', s: 'a wraith' }, { p: 'dire rats', s: 'a dire rat' }, { p: 'will-o-wisps', s: 'a will-o-wisp' },
    ];
    const PLACE = ['the old mill', 'the north ridge', 'the sunken road', "Fenwick's well", 'the mine shafts',
      'the river ford', 'the crossroads', 'the chapel ruin', "the miller's barn", 'the ridge path'];
    const DOER = ['Fenwick', 'Torvald the smith', 'Zoltan the dice-man', 'Old Marta', "the miller's boy",
      'Brother Cuthbert', 'the reeve', 'Widow Ashby', 'Cobb the tanner'];
    // bare nouns (no leading article) - they follow a possessive: "${doer}'s ${val}"
    const VAL = ['wheel of cheese', 'prize goat', 'three good hens', 'silver locket', 'barrel of cider',
      'chapel bell', 'sack of silver', 'best boots'];
    const GOOD = ['iron', 'salt', 'wool', 'candle-tallow', 'good rope', 'horseshoes', 'lamp oil'];
    const ANIMAL = ['a goat', 'a passing hen', "the reeve's dog", 'a sleeping cat', "Marta's prize sow"];
    const DRINK = ['honeyed ale', 'dark stout', 'spiced cider', 'elderberry wine', 'barley beer'];
    const cr = P(CREAT), pl = P(PLACE), doer = P(DOER), val = P(VAL),
      good = P(GOOD), animal = P(ANIMAL), drink = P(DRINK);
    const TOPICS = [
      () => [['patron', `Someone spotted ${cr.p} out past ${pl} again.`],
        ['rosalind', `${cap(pl)}? Third traveler this week to say so.`],
        ['drunk', `I'd wrestle ${cr.s}. Tiny arms, strong opinions.`]],
      () => [['drunk', `${doer}'s ${val} went missing. Clean gone.`],
        ['patron', `${cap(doer)} blames ${cr.p}. Always blames ${cr.p}.`],
        ['rosalind', `Boy, you better hope it turns up before he blames you.`]],
      () => [['rosalind', `Rain's coming - the road to ${pl} will be all mud by dawn.`],
        ['patron', `Then another ${drink} while it passes, love.`],
        ['drunk', `Mud, rain, ${drink} - all the same to me by the third cup.`]],
      () => [['patron', `Price of ${good}'s gone mad. ${doer}'s fuming over it.`],
        ['drunk', `${cap(good)}? I once built a shed with hope and spit.`],
        ['rosalind', `That shed fell on ${animal}, Bram. We ALL remember, boy.`]],
      () => [['patron', `${doer} was shouting at ${pl} again this morning.`],
        ['rosalind', `${cap(doer)} shouts at everything. Last week it was ${animal}.`],
        ['drunk', `In fairness, ${animal} probably started it.`]],
      () => [['drunk', `One more floor below and I retire. I always say that.`],
        ['rosalind', `The closest you've been to the dungeon is ${pl}, Bram.`],
        ['patron', `Falling down the cellar steps isn't delving, lad.`]],
      () => [['patron', `New folk moved in out by ${pl}. Lanterns burning late.`],
        ['rosalind', `Any of them handsome? Asking for the town's morale, girl.`],
        ['drunk', `I'll welcome them. I'm very welcoming after a ${drink}.`]],
      () => [['drunk', `A bard passed through singing of ${cr.p} on ${pl}.`],
        ['patron', `It's an omen. Last time, ${doer}'s hens stopped laying.`],
        ['rosalind', `Settle down, lad, it's a song, not a curse.`]],
    ];
    return P(TOPICS)().map(([who, text]) => ({ who, text }));
  }

  _cannedTavernConvo() {
    const C = [
      [['drunk', ["I swear the golem on the sign winked at me.", "That sign golem just winked. I saw it."]],
       ['patron', ["That's the ale winking, dear.", "Sure it did. And my herbs sing lullabies."]],
       ['rosalind', ["Boy, you say that every single night.", "If the sign starts buying rounds, THEN I'll worry."]]],
      [['patron', ["Roads past the mill are crawling with imps again.", "Imps by the mill road again - thick as flies."]],
       ['rosalind', ["Third traveler to say so this week, girl.", "Aye, everyone's saying it. Bad season."]],
       ['drunk', ["Imps? Wrestled one once. Tiny arms. Strong opinions.", "I fought an imp once. We're friends now. Sort of."]]],
      [['rosalind', ["That's your third since noon, love.", "Your mug's emptier than my cellar again, Bram."]],
       ['drunk', ["Counting's for tax men!", "A wizard told me ale counts as bread."]],
       ['patron', ["He'll be singing by sundown, lad.", "Somebody hide the lute before he finds it."]]],
      // Magda has her own serve-line system and stands at the bar, not the
      // regulars' table (Obsidian 977). She stays a rare voice HERE - the
      // play-loop drops these lines outright if she isn't actually near the
      // group, so keeping a handful is safe.
      [['magda', ["Hearth's drawing nice tonight.", "Fire's behaving itself for once."]],
       ['patron', ["Best seat in Embervale, that couch.", "I'd trade my cart for an evening on that couch."]],
       ['drunk', ["I called it first! ...where's my mug.", "That couch and I have an understanding."]]],
      [['patron', ["Fenwick was shouting at the well again.", "Old Fenwick's arguing with the well. Again."]],
       ['rosalind', ["He shouts at everything, girl. Last week it was a chicken.", "The well never answers back. That's why he likes it."]],
       ['drunk', ["The chicken started it.", "In his defense, that chicken had a look."]]],
      [['drunk', ["One more floor, then I retire. I always say that.", "Someday I'll clear a floor myself. Someday."]],
       ['rosalind', ["You've never set foot below, Bram.", "The closest you've been to the dungeon is the cellar, lad."]],
       ['patron', ["The stairs don't count, love.", "Falling down the cellar steps isn't delving."]]],
      // Rosalind joins the room's banter (Obsidian 857) - she was the only
      // regular who never spoke unless the player walked up to her.
      [['rosalind', ["Quiet night. Someone buy me something loud.", "Mmm, slow evening. Surprise me, someone."]],
       ['patron', ["You've a tab longer than the bar, Ros.", "Your coin purse says otherwise, girl."]],
       ['drunk', ["I'd buy, but my coin's... resting.", "Put it on my tab! ...what do you mean 'no'."]]],
      [['patron', ["Some adventurer was eyeing the stairs earlier.", "Saw a hero poking about the stairwell."]],
       ['rosalind', ["Was he handsome? Asking for a friend.", "*sips* If they're pretty, send them my way."]],
       ['patron', ["Behave, Ros. This is a respectable house.", "Settle down, lass - the rooms are for SLEEPING."]]],
      [['rosalind', ["This fire's gone low and so have I.", "I could use another round before I wilt entirely."]],
       ['patron', ["Wave Magda down, then, not us, love.", "We're not the barkeep, dear - go ask."]],
       ['drunk', ["She'll wilt into someone's lap, more like.", "The lady wilts nightly, regular as the moon."]]],
      // 954: a much larger bank so the room doesn't loop the same six exchanges.
      [['patron', ["Harvest fair's coming. My turnips are the size of my head.", "Fair's near. I've a marrow that'd frighten a troll."]],
       ['drunk', ["I judged the marrows once. *hic* Ate the winner.", "One year I WAS the marrow. Long night."]],
       ['rosalind', ["You judged nothing but the bottom of a cup, Bram.", "Boy, the only thing you've ever weighed is your tab."]]],
      [['drunk', ["My cousin swears the mine's haunted now.", "They say lights move in the old mine shafts."]],
       ['patron', ["Everything's haunted after your cousin's had a few.", "That's not ghosts, that's the miners' lanterns."]],
       ['rosalind', ["Haunted or not, I'm not walking home past it alone, lad.", "Ghosts don't drink. More's the pity, girls."]]],
      [['magda', ["Rain's coming - my knee never lies.", "Sky's the colour of old pewter. Storm by dusk."]],
       ['patron', ["Then I'll take the long way home. Round the ale.", "Best wait it out here, then. Another round?"]],
       ['drunk', ["I love a storm! ...indoors. With a mug.", "Rain reminds me of soup. Everything reminds me of soup."]]],
      [['patron', ["Price of iron's gone mad. Torvald's fuming.", "Heard the smith's charging double for nails now."]],
       ['drunk', ["Nails? I built a whole shed with hope and spit.", "Who needs nails. I lash mine with regret."]],
       ['rosalind', ["That shed fell on a goat, Bram. We ALL remember, boy.", "Your 'shed' is a rumour and a pile of splinters."]]],
      [['drunk', ["A bard passed through singing of a red comet.", "Some minstrel said the stars are rearranging."]],
       ['rosalind', ["A comet? How romantic. Someone hold my drink.", "Stars rearranging - like my plans every evening."]],
       ['patron', ["It's an omen, mark me. Always is, boy.", "Last comet, my hens stopped laying for a month."]]],
      [['patron', ["The bridge toll went up again. Daylight robbery.", "They're taxing the river now, I swear it."]],
       ['rosalind', ["Take the ford, love. Costs nothing but wet boots.", "Everyone taxes something these days, girl."]],
       ['drunk', ["I swam it once. Owe a fish an apology.", "The river and I have history. Cold history."]]],
      [['rosalind', ["Someone left flowers on my windowsill. No note.", "A secret admirer, or a very confused bee."]],
       ['drunk', ["Wasn't me! ...should it have been me?", "Flowers? I gave a girl a turnip once. It went poorly."]],
       ['patron', ["Whoever it is, they've got taste, dear.", "Romance is fine. Just don't let it go to your head, girl."]]],
      // Magda kept for the safety-announcement beat (Obsidian 977) - the
      // play-loop still drops it unless she's actually near the table.
      [['magda', ["Wolves came down from the ridge in the night.", "Sheep's spooked - something's prowling the north field."]],
       ['patron', ["I'll walk the ladies home, then. For safety.", "Best keep the shutters barred a few nights."]],
       ['drunk', ["I'd fight a wolf. I've got the beard for it.", "A wolf looked at me once. We both left."]]],
      [['patron', ["New family moved into the old mill house.", "Saw lanterns in the mill - someone's fixing it up."]],
       ['drunk', ["Good. That place has been dark too long.", "I'll bring 'em a housewarming mug, personally."]],
       ['rosalind', ["Any of them handsome? For the town's morale, boy.", "I'll go welcome them. Purely neighbourly, of course."]]],
      [['drunk', ["I've a system for the dice down at the market.", "Zoltan's stall is a scam and I love it dearly."]],
       ['patron', ["Your 'system' cost you a boot last week.", "The only thing you win at dice is regret."]],
       ['magda', ["Gamble in here and you'll owe me the table.", "Keep the dice outside. This is a drinking house."]]],
    ];
    // 954: don't replay the exchange you just heard - cycle through a shuffled
    // order so the room feels like it has a memory instead of six lines on loop.
    if (!this._convoOrder || !this._convoOrder.length) {
      this._convoOrder = C.map((_, i) => i).sort(() => Math.random() - 0.5);
    }
    const idx = this._convoOrder.shift();
    const convo = C[idx];
    return convo.map(([who, variants]) => ({ who, text: variants[Math.floor(Math.random() * variants.length)] }));
  }

  // 1038: mood-matched canned banter. When two regulars have soured on each
  // other the exchange snipes; when they are close it warms up. Generic, so it
  // fits any pair (the caller remaps the speakers onto the near pair).
  toneConvo(kind) {
    const bank = kind === 'snipe' ? SNIPE_CONVOS : FRIENDLY_CONVOS;
    const key = kind === 'snipe' ? '_snipeOrder' : '_friendOrder';
    if (!this[key] || !this[key].length) this[key] = bank.map((_, i) => i).sort(() => Math.random() - 0.5);
    return bank[this[key].shift()].map((text) => ({ who: 'drunk', text }));
  }

  // Pick and PRE-SYNTHESIZE this visit's ambient exchanges (Obsidian 736):
  // two exchanges are chosen once at tavern ENTRY and their lines pushed
  // through neuralVoice.preload in a single burst, so the table-talk that
  // plays while the player idles comes entirely from cache - zero periodic
  // Kokoro inference while "just chilling in the tavern". Battery saver
  // (Web Speech) has nothing to prewarm; a not-yet-loaded model is never
  // force-loaded for ambience (the lines would just fall back to captions).
  prepareTavernConvo() {
    const plans = [this.composeTavernConvo(), this.composeTavernConvo()];
    if (!this.batterySaver) {
      // Preferred: warm the KittenTTS lite engine (738) - tavern lines then
      // synthesize on CPU for pennies. Only if it's unavailable do we fall
      // back to prewarming the lines through Kokoro (736's one-burst rule).
      import('./liteVoice.js').then(({ liteVoice }) => liteVoice.load()).then((ok) => {
        if (ok) return;
        const VOICE = {
          magda: { voice: 'af_kore', speed: 0.95 },
          patron: { voice: 'af_sarah', speed: 1.0 },
          drunk: { voice: 'bm_daniel', speed: 0.82 },
        };
        return import('./neuralVoice.js').then(({ neuralVoice }) => {
          if (!neuralVoice.ready) return;
          for (const plan of plans) {
            for (const t of plan) neuralVoice.preload(t.text, VOICE[t.who])?.catch?.(() => {});
          }
        });
      }).catch(() => {});
    }
    return plans;
  }

  // Show an animated ellipsis above the speaker (anchor) the instant a line is
  // queued, then swap it for the real caption the moment audio actually starts
  // playing -- never both at once, and never the caption before the voice.
  // `show` defaults to the standard subtitle bar; callers with a different
  // caption presentation (e.g. the multiplayer roast floater) can override it.
  // A 1.5s safety-net timeout shows the caption regardless if no onStart ever
  // fires (headless/voiceless browsers, a failed generate(), etc.) so a line
  // is never silently lost.
  sayGated(game, speaker, line, cast, anchor, { durationMs = 4200, show, onShown, priority = false, _drained = false } = {}) {
    if (!this.enabled) return;
    // Direct-conversation lines outrank ambient chatter (878): an ambient
    // tavern line used to SUPERSEDE Rosalind's pending reply gate, so her
    // line was silently dropped. Now the non-priority newcomer is the one
    // that gets dropped while a priority gate is still pending.
    if (this._activeGate && this._activeGate.priority && !priority) return;
    // 907: never speak OVER a line whose audio is still playing - park this one
    // and let it speak when the current line ENDS (latest pending wins so the
    // player's most recent choice is what gets voiced). A 6s safety force-plays
    // if the current line never signals its end.
    if (this._speaking && !_drained) {
      clearTimeout(this._pendingTimer);
      this._pending = { game, speaker, line, cast, anchor, opts: { durationMs, show, onShown, priority } };
      if (anchor && game?.ui?.floaters) game.ui.floaters.showThinking(anchor); // she's about to reply
      this._pendingTimer = setTimeout(() => this._drainPending(), 6000);
      return;
    }
    this._clearGate(); // otherwise a new line supersedes whatever was pending; no stacked ellipses
    const hasBubble = !!(anchor && game?.ui?.floaters);
    if (hasBubble) game.ui.floaters.showThinking(anchor);
    // Caption ABOVE the speaker's head (Obsidian 780, comic-bubble style)
    // when we have a world anchor; the fixed bottom bar is the fallback for
    // anchorless lines (system notices, the co-op roast floater overrides via
    // `show`).
    // 959: the caption must stay up for the WHOLE audio, then hold 2-3s and
    // fade - it used to expire after the fixed durationMs GUESS (often shorter
    // than the actual voice line), so the bubble vanished mid-sentence and the
    // onEnd handler re-popped it: flicker. Show it with a generous window (it's
    // superseded the instant onEnd fires with the real 2.6s linger below); the
    // 14s cap only matters if an end callback is somehow missed.
    const showMs = Math.max(durationMs, 14000);
    const doShow = show || (() => {
      if (hasBubble) game.ui.floaters.showSpeech(anchor, speaker, line, showMs);
      else game.ui.showSubtitle(speaker, line, showMs);
    });
    // Mark a caption as "speech active" for its whole visible window (Obsidian
    // 838): npcSpeechActive is otherwise audio-only, so on silent/loading configs
    // ambient turns fired back-to-back and the bubbles flashed. Now the next turn
    // waits for this line's bubble to clear even when there's no audio.
    if (game) game._speechCaptionUntil = performance.now() + durationMs;
    let started = false;
    const gate = { fallback: null };
    const finish = () => {
      if (started) return;
      started = true;
      clearTimeout(gate.fallback);
      if (hasBubble) game.ui.floaters.hideThinking();
      doShow();
      // 907: a line's audio has begun - block any newcomer until it ends. Safety
      // resets _speaking if the end callback is missed (durationMs + buffer).
      this._speaking = true;
      clearTimeout(this._speakSafety);
      this._speakSafety = setTimeout(() => { this._speaking = false; this._drainPending(); }, durationMs + 4000);
      if (this._activeGate === gate) this._activeGate = null;
      // Fires the instant her line actually SHOWS (thinking pill -> caption), so
      // callers can reveal reply choices only AFTER she's spoken (Obsidian 848).
      try { onShown && onShown(); } catch { /* caller hook must not break speech */ }
    };
    const cancel = () => {
      if (started) return;
      started = true;
      clearTimeout(gate.fallback);
      if (hasBubble) game.ui.floaters.hideThinking();
      // 907: this line will never produce audio - it isn't blocking anyone; free
      // the slot and let a parked line (if any) speak.
      this._speaking = false;
      clearTimeout(this._speakSafety);
      this._drainPending();
      if (this._activeGate === gate) this._activeGate = null;
    };
    gate.cancel = cancel;
    gate.priority = priority;
    // TRUE safety net only (Obsidian 728): 1.5s raced fresh Kokoro synthesis
    // (several seconds for an uncached line), so the caption regularly beat
    // the audio - the exact defect the gate exists to prevent. Every path
    // that will never produce audio already calls onCancel explicitly
    // (disabled, Kokoro skipped mid-download, Web Speech unavailable/threw),
    // so this timer only catches the no-callback corners (e.g. a queued
    // utterance whose onstart never fires on voiceless configs).
    gate.fallback = setTimeout(finish, 10000);
    // Caption LINGERS ~2s past the audio (906): when playback actually ends, keep
    // the bubble up for a beat more so it doesn't vanish the instant they stop
    // talking. Only extends THIS line's caption (guarded on the gate) and only
    // if it's still the one showing.
    const onEnd = () => {
      // Linger ~3s past the audio (906/921): re-show THIS speaker's own bubble
      // (keyed by anchor, so it never touches another NPC's caption). No longer
      // gated on _activeGate - with per-anchor bubbles a newer line from a
      // DIFFERENT speaker must not cancel this one's linger.
      if (hasBubble) game.ui.floaters.showSpeech(anchor, speaker, line, 3000);
      else game.ui.showSubtitle(speaker, line, 3000);
      if (game) game._speechCaptionUntil = Math.max(game._speechCaptionUntil || 0, performance.now() + 3000);
      // 907: audio finished - free the slot and let any parked line speak now.
      this._speaking = false;
      clearTimeout(this._speakSafety);
      this._drainPending();
    };
    this._activeGate = gate;
    this.speakAs(line, cast, anchor, { onStart: finish, onCancel: cancel, onEnd });
  }

  // 907: play the line parked while another was speaking. Latest pending wins;
  // a short beat after the previous line so they don't butt right up together.
  _drainPending() {
    clearTimeout(this._pendingTimer); this._pendingTimer = null;
    const p = this._pending;
    if (!p) return;
    this._pending = null;
    setTimeout(() => {
      this.sayGated(p.game, p.speaker, p.line, p.cast, p.anchor, { ...p.opts, _drained: true });
    }, 180);
  }

  // Drop the pending ellipsis->caption gate (if any) WITHOUT ever showing the
  // caption -- used when the speaker is cut off before audio starts (dies,
  // gets superseded by a new line, etc.).
  _clearGate() {
    if (this._activeGate) this._activeGate.cancel();
    this._activeGate = null;
  }

  // Figure out what the target deserves to be mocked for.
  analyze(game, elite, target) {
    const now = performance.now();
    if (target.local) {
      const p = game.player;
      const d = Math.hypot(p.pos.x - elite.pos.x, p.pos.z - elite.pos.z);
      if (p.hp / p.maxHp < 0.25) return 'lowhp';
      if (now - (p._lastPotionAt || 0) < 4000) return 'chug';
      const moving = p.moveDir.x || p.moveDir.z;
      if (!moving && now - (p._lastAttackAt || 0) > 5000) return 'idle';
      // TF movement prediction: big displacement pointing away = runner
      const pred = learner.predict(p);
      if (pred) {
        const mag = Math.hypot(pred.dx, pred.dz);
        if (mag > 1.6) {
          const ax = elite.pos.x - p.pos.x, az = elite.pos.z - p.pos.z;
          const dot = pred.dx * ax + pred.dz * az;
          if (dot < 0) return 'flee';
        }
      }
      if (d > 9 && !game.hasLineOfSight(elite.pos, p.pos)) return 'hide';
      if (d > 6 && now - (p._lastAttackAt || 0) < 2500) return 'kite';
      return 'generic';
    }
    // remote players: position-based reads only
    const d = Math.hypot(target.pos.x - elite.pos.x, target.pos.z - elite.pos.z);
    if (d > 9 && !game.hasLineOfSight(elite.pos, target.pos)) return 'hide';
    if (d > 7) return 'flee';
    return 'generic';
  }

  update(dt, game) {
    if (!this.enabled || !game.player || game.inTown) return;
    // Tell the neural voice how hot the fight is: it skips a fresh (expensive)
    // TTS generation while a big melee is underway, deferring to a calm moment.
    if (game.player) {
      const pp = game.player.pos;
      const near = game.enemies.reduce((n, e) => (!e.dead && Math.hypot(e.pos.x - pp.x, e.pos.z - pp.z) <= 12 ? n + 1 : n), 0);
      import('./neuralVoice.js').then(({ neuralVoice }) => {
        neuralVoice.reportCombatLoad?.(near);
        this._preloadApproach(game, neuralVoice);
      }).catch(() => {});
    }
    // One-time foul greeting the moment you get near a mob leader (host talks).
    if (!net.active || net.isHost) {
      const p = game.player;
      for (const e of game.enemies) {
        if (e.dead || e._greeted || !(e.elite || e.miniboss || e.isBoss)) continue;
        if (Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) > 11) continue;
        e._greeted = true;
        // Use the line we already pre-synthesized on approach, if any, so
        // speakAs() below hits the neural cache and plays back instantly
        // instead of hitching on a fresh generate() mid-aggro.
        const line = e._pendingLine || GREETINGS[Math.floor(Math.random() * GREETINGS.length)].replaceAll('{name}', game.playerName());
        this._activePreloads.delete(e);
        this.deliver(game, e, line);
        if (net.isHost) net.send({ t: 'roast', txt: line, ty: e.typeId, ei: e.netId });
        this.timer = Math.max(this.timer, 6); // don't immediately double up with periodic chatter
        return;
      }
    }
    // Bosses also banter periodically (they don't carry the `elite` flag), so
    // an act lord in a fight speaks in its own voice with its own lines.
    const elite = game.enemies.find((e) => !e.dead && (e.elite || e.isBoss) && e.state && e.state !== 'idle');
    if (!elite) { this.timer = Math.min(this.timer, 4); return; }
    // guests just listen; the host does the talking
    if (net.active && !net.isHost) return;

    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 9 + Math.random() * 6;

    // pick a victim: local player or a connected guest. Elites know your NAME.
    const targets = [{ local: true, cls: game.player.classDef.name, name: game.playerName() }];
    if (net.isHost) {
      for (const rp of game.remotePlayers.values()) {
        if (!rp.dead && !rp.away) targets.push({ local: false, pos: rp.target, cls: (rp.cls || 'hero'), name: rp.name });
      }
    }
    const target = targets[Math.floor(Math.random() * targets.length)];

    // Bosses sometimes drop one of their OWN personality lines instead of the
    // shared elite banter, so each act lord feels distinct in a fight.
    if (elite.isBoss && BOSS_LINES[elite.act] && elite._introDone && Math.random() < 0.5) {
      const bank = BOSS_LINES[elite.act];
      let bl = bank[Math.floor(Math.random() * bank.length)];
      const who = target.name || (target.cls ? String(target.cls) : 'hero');
      bl = bl.replaceAll('{name}', who);
      this.lastCategory = 'boss';
      this.deliver(game, elite, bl);
      if (net.isHost) net.send({ t: 'roast', txt: bl, ty: elite.typeId, ei: elite.netId });
      return;
    }

    let category;
    if (!elite._introDone) { category = targets.length > 1 ? 'duo' : 'intro'; elite._introDone = true; }
    else category = this.analyze(game, elite, target);
    if (category === 'generic' && Math.random() < 0.4) category = 'ability';
    if (category === this.lastCategory && Math.random() < 0.5) category = 'generic';
    this.lastCategory = category;

    const pretty = (c) => { const s = String(c || 'hero'); return s.charAt(0).toUpperCase() + s.slice(1); };
    // address by real name most of the time, class as an insult otherwise
    const address = target.name && Math.random() < 0.7 ? target.name : pretty(target.cls);
    const bank = LINES[category] || LINES.generic;
    let line = bank[Math.floor(Math.random() * bank.length)];
    const name2 = targets.length > 1 ? targets[(targets.indexOf(target) + 1) % targets.length].name || 'friend' : 'friend';
    // they know your kit: mock one of the target class's actual abilities
    const clsDef = Object.values(CLASSES_BY_NAME).find((c) => c.name === pretty(target.cls));
    const ability = clsDef ? clsDef.abilities[Math.floor(Math.random() * clsDef.abilities.length)].name : 'flailing';
    // The player's NAME must never be the last word — a trailing name reads as an
    // awkward tacked-on pause. If the template ends with {name}, swap that final
    // one for an epithet; the name still lands earlier in other lines.
    if (/\{name\}[^A-Za-z0-9]*$/.test(line)) {
      const epithets = [pretty(target.cls), 'coward', 'fool', 'worm', 'wretch', 'little one'];
      const ep = epithets[Math.floor(Math.random() * epithets.length)];
      line = line.replace(/\{name\}([^A-Za-z0-9]*)$/, ep + '$1');
    }
    line = line.replaceAll('{name}', address).replaceAll('{name2}', pretty(name2)).replaceAll('{ability}', ability);

    this.deliver(game, elite, line);
    if (net.isHost) net.send({ t: 'roast', txt: line, ty: elite.typeId, ei: elite.netId });
  }

  onPlayerDeath(game, cls) {
    if (!this.enabled) return;
    const elite = game.enemies.find((e) => !e.dead && e.elite);
    if (!elite) return;
    const line = LINES.playerDeath[Math.floor(Math.random() * LINES.playerDeath.length)].replaceAll('{name}', cls);
    this.deliver(game, elite, line);
    if (net.isHost) net.send({ t: 'roast', txt: line, ty: elite.typeId, ei: elite.netId });
  }

  deliver(game, elite, line) {
    // Act bosses + the Dungeon Lord get their OWN voice (they all share the
    // golem typeId otherwise). Everyone else speaks in their type cast.
    const cast = (elite.isBoss && BOSS_CAST[elite.act]) ? BOSS_CAST[elite.act] : this.pickVoice(elite.typeId);
    // Slower/deeper casts (dragons, golems) get a longer caption window so the
    // subtitle stays up for the full pitched-down, slowed-down line.
    const dur = Math.round(Math.min(7000, Math.max(2200, 3600 / (cast.rate || 1))));
    this.sayGated(game, elite.name || 'Elite', line, cast, elite.pos, { durationMs: dur });
  }

  // While the player is on a boss floor but a boss/elite/miniboss hasn't been
  // aggroed yet (_greeted still false), pre-synthesize its opening line once
  // it's within a generous radius, so aggro plays it back instantly instead of
  // hitching on a mid-fight generate(). Battery-saver skips this entirely: its
  // Web Speech fallback is already instant, no synth to hide. Guests never
  // preload (they don't drive combat/greeting logic; only the host talks).
  _preloadApproach(game, neuralVoice) {
    if (this.batterySaver || !neuralVoice.ready) return;
    if (net.active && !net.isHost) return;
    // Floor change (or leaving/re-entering a boss floor): the old preload no
    // longer applies to anything on screen, so drop it rather than let it
    // accumulate across floors.
    if (this._preloadFloor !== game.floor) {
      this._preloadFloor = game.floor;
      this._cancelActivePreloads(neuralVoice);
    }
    const p = game.player;
    for (const e of game.enemies) {
      if (e.dead || e._greeted || !(e.elite || e.miniboss || e.isBoss)) continue;
      if (Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) > 18) continue;
      // Pick (and pin) the line once so every subsequent preload tick and the
      // eventual aggro delivery all refer to the exact same synthesized audio.
      if (!e._pendingLine) {
        e._pendingLine = GREETINGS[Math.floor(Math.random() * GREETINGS.length)].replaceAll('{name}', game.playerName());
      }
      const cast = (e.isBoss && BOSS_CAST[e.act]) ? BOSS_CAST[e.act] : this.pickVoice(e.typeId);
      const voice = cast.kokoro || 'af_heart';
      const speed = cast.kSpeed || cast.rate || 1;
      this._activePreloads.set(e, { text: e._pendingLine, voice, speed });
      neuralVoice.preload(e._pendingLine, { voice, speed });
    }
  }

  // Discard every in-flight/finished-but-unplayed preload (cancels generation
  // still running and evicts any cached-but-unspoken buffer). Used on floor
  // change and on death, so a killed boss can never speak posthumously and the
  // preload cache never grows unbounded (one line per boss, then gone).
  _cancelActivePreloads(neuralVoice) {
    for (const info of this._activePreloads.values()) {
      neuralVoice.cancelPreload?.(info.text, { voice: info.voice, speed: info.speed });
    }
    this._activePreloads.clear();
  }

  // Immediately silence a speaker (used when a talking elite/boss is killed so a
  // dying voice cuts off at once). Cancels Web Speech, asks the neural voice to
  // stop any playback, AND cancels/discards any in-flight or preloaded-but-
  // unplayed opening line so a boss that dies mid-synthesis never speaks after
  // death. Safe to call even if nothing is speaking or preloading.
  stopSpeaking() {
    // A pending ellipsis for a line that hasn't started playing yet must
    // vanish with nothing shown -- the speaker is being cut off (death, etc.).
    this._clearGate();
    try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch { /* */ }
    import('./neuralVoice.js').then(({ neuralVoice }) => {
      neuralVoice.stop?.();
      this._cancelActivePreloads(neuralVoice);
    }).catch(() => {});
  }

  // Damage-event taunt: fires when the player lands a MAJOR blow on an elite/boss
  // (`dealt` = fraction of that enemy's max HP) or takes a major hit from one
  // (`taken` = fraction of the player's max HP). Rate-limited so it never machine
  // guns: at least 6s since the last line, and only some of the time. Gated by
  // the same enabled setting as periodic chatter; host-authoritative in co-op.
  onBigHit(game, { dealt = 0, taken = 0, enemy } = {}) {
    if (!this.enabled || !game.player || game.inTown) return;
    if (net.active && !net.isHost) return;
    const now = performance.now();
    if (now - (this._lastBigHitAt || 0) < 6000) return;
    // Only react to genuinely big swings, and only sometimes.
    const big = dealt >= 0.18 || taken >= 0.22;
    if (!big || Math.random() > 0.5) return;
    // The speaker is the involved boss/elite if given, else the nearest engaged one.
    let sp = enemy && !enemy.dead && (enemy.elite || enemy.isBoss) ? enemy : null;
    if (!sp) {
      const p = game.player.pos;
      sp = game.enemies.find((e) => !e.dead && (e.elite || e.isBoss)
        && Math.hypot(e.pos.x - p.x, e.pos.z - p.z) <= 12);
    }
    if (!sp) return;
    this._lastBigHitAt = now;

    const name = game.playerName();
    let line;
    if (taken >= 0.22) {
      // the boss/elite just crunched the player
      const bank = ['Feel THAT, {name}?', 'That is what it costs to face me, {name}.', 'Still standing? Not for long.'];
      line = bank[Math.floor(Math.random() * bank.length)];
    } else {
      // the player just chunked the boss/elite: grudging or furious
      const bank = ['A scratch, {name}. Nothing more.', 'You DARE wound me?!', 'That one stung. You will pay it back in blood.'];
      line = bank[Math.floor(Math.random() * bank.length)];
    }
    line = line.replaceAll('{name}', name);
    this.deliver(game, sp, line);
    if (net.isHost) net.send({ t: 'roast', txt: line, ty: sp.typeId, ei: sp.netId });
    this.timer = Math.max(this.timer, 6); // don't double up with periodic chatter
  }
}

export const roaster = new Roaster();
