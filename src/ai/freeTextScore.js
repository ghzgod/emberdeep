// Local scorer for typed free text in Rosalind's chat (1035). Pure, no imports,
// no allocation beyond one small result object per typed line (it runs on a key
// press, never per frame). Classifies the line into kinds (kind, flirty, funny,
// rude, crude, off-topic) and folds them into one integer score -2..2, the same
// scale as the model's own "score" field and the choice buttons' warmth.

// Strong insults match anywhere; weak words (stupid, boring, fat, dumb, trash,
// annoying, stink) only when aimed at her ("you are so boring"), so "I love your
// fat laugh" and "whatever you like" stay warm. A negation right before the hit
// ("you're not boring", "I don't hate you") cancels it.
const RUDE = /\b(fuck (you|off)|shut up|idiot|ugly|hate you|bitch|slut|whore|disgusting|pathetic|loser|bastard|moron|go away|piss off|screw you|you suck|get lost|leave me alone|creep|(you|you'?re|youre|u|ur|you are) +(so |such an? |really |very |just )?(stupid|boring|fat|dumb|annoying|trash|stinky?))\b/gi;
const NEGATED = /(?:\b(?:not|never|no|isn'?t|aren'?t|don'?t|doesn'?t|wasn'?t|wouldn'?t|cannot|can'?t|nobody|none)|n't) +(?:\w+ +)?$/i;
function isRude(t) {
  RUDE.lastIndex = 0;
  let m;
  while ((m = RUDE.exec(t))) {
    const before = t.slice(Math.max(0, m.index - 18), m.index);
    if (/\b(want to|wanna|to|let me|would|could|gonna) $/i.test(before)) continue;
    if (NEGATED.test(before)) continue;
    // "you are not stupid": the negation sits inside the aimed match
    if (/\b(?:not|never) /i.test(m[0])) continue;
    return true;
  }
  return false;
}
const CRUDE = /\b(fuck(ing)?|shag|bang you|sex|naked|nude|horny|tits|boobs|ass|dick|cock|pussy|blowjob|undress|strip|bed you|ride me|get laid|hook up|bend you)\b/i;
const FLIRTY = /\b(kiss|take me|all night|sexy|want you|touch you|bedroom|come home with|spend the night|gorgeous|beautiful|handsome|stunning|cute|your eyes|your smile|your lips|your hair|you look|dance with me|hold you|hold your hand|go on a date|darling|babe|beautiful stranger|(you'?re|youre|you are|you look) +(so |very |really )?pretty)\b/i;
// forward moves need a you/me/intent cue; bare "tonight", "bed" or "room" is tavern talk
const FORWARD = /\b(kiss|take me|all night|want you|touch you|bedroom|come home with|spend the night|stay (with me|the night)|(go|take me|lead me|show me|follow you|come|up)\b[^.?!]{0,15}\bupstairs|(to|in|see|visit|into) your (room|bed|place)|tonight\b[^.?!]{0,20}\b(with me|with you|together)|(with me|with you|together)\b[^.?!]{0,20}\btonight)\b/i;
const KIND = /\b(thank(s| you)?|please|sorry|appreciate|how are you|how('?s| is) your (night|day|evening)|are you (ok|alright|well)|nice to meet|pleasure|company|buy you|join you|sit with you|tell me about|your story|you seem|glad|kind|sweet|wonderful|lucky|enjoy|cheers|good evening|evening)\b/i;
const FUNNY = /(\bhaha+\b|\blol\b|\bjoke\b|\bwalks into a\b|\bpun\b|\bfunny\b|\bwhy did the\b|\bknock knock\b|\bsuch a (good|bad) (pun|joke)\b|\bdo you come here often\b|\bif you were a\b|\bwere you a\b|\bfell for you\b|\bfell from heaven\b|😂|🤣|:\)|;\)|\bhehe\b)/i;
// words that have no place in a tavern chat with a barmaid
const OFFTOPIC = /\b(stock|crypto|bitcoin|homework|javascript|python|spreadsheet|wifi|iphone|android|youtube|taxes|download|software|server|password|email|keyboard|monitor|internet|windows update|ai model|chatgpt|presidential|weather forecast)\b/i;

// score: -2 cold shoulder .. 2 forward. kinds: which of the categories fired.
// adult picks how crude talk lands: welcome in 18+ mode, a turn-off otherwise.
export function classifyFreeText(text, adult = false) {
  const t = String(text || '').trim();
  const kinds = [];
  if (!t) return { score: 0, kinds: ['empty'] };
  const words = t.split(/\s+/).filter(Boolean);
  const letters = t.replace(/[^a-z]/gi, '');
  // keyboard mash / one-letter spam / no vowels: off-topic noise
  const noise = letters.length < 2 || (letters.length >= 5 && !/[aeiou]/i.test(letters)) || /(.)\1{4,}/.test(t) || /asdf|qwer|zxcv|hjkl|sdfg|dfgh/i.test(t) || (words.length === 1 && letters.length > 14);
  const rude = isRude(t), crude = CRUDE.test(t), flirty = FLIRTY.test(t) || FORWARD.test(t), kind = KIND.test(t), funny = FUNNY.test(t);
  const off = noise || OFFTOPIC.test(t);
  if (rude) kinds.push('rude');
  if (crude) kinds.push('crude');
  if (flirty) kinds.push('flirty');
  if (kind) kinds.push('kind');
  if (funny) kinds.push('funny');
  if (off) kinds.push('off-topic');
  let score = 0;
  if (rude) score = -2;
  else if (crude) score = adult ? 2 : -1;
  else if (flirty) score = (FORWARD.test(t) && words.length >= 3) ? 2 : 1;
  else if (kind || funny) score = 1;
  else if (off) score = 0;
  // a wall of caps shouts: cool it a notch, never warms
  if (letters.length > 8 && letters === letters.toUpperCase() && score > 0) score -= 1;
  return { score, kinds: kinds.length ? kinds : ['plain'] };
}

// Integer -2..2 only (kept for callers that just want the number).
export function scoreFreeText(text, adult = false) {
  return classifyFreeText(text, adult).score;
}

// score -2..2 -> flirt tier 0..3 (the same tiers the choice buttons use)
export function scoreToTier(score) {
  const s = Math.max(-2, Math.min(2, Math.round(Number(score) || 0)));
  return s <= -1 ? 0 : s === 0 ? 1 : s === 1 ? 2 : 3;
}

// Per-exchange spam guard. `hist` is the caller's own { at:[ms...], text:[...] }
// kept on the NPC. A line that repeats one of the last four, is a single word
// under 3 letters, or arrives within 6s of the previous typed line cannot WARM
// her (it can still cool her: insults are never rate limited). Returns the
// (possibly capped) score and records the line.
export function capFreeScore(score, text, hist, now = Date.now()) {
  const norm = String(text || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  hist.at = hist.at || []; hist.text = hist.text || [];
  const repeat = hist.text.slice(-4).includes(norm);
  const fast = hist.at.length && now - hist.at[hist.at.length - 1] < 6000;
  const tiny = norm.length < 3;
  hist.text.push(norm); hist.at.push(now);
  if (hist.text.length > 8) { hist.text.shift(); hist.at.shift(); }
  if (score > 0 && (repeat || fast || tiny)) return { score: 0, capped: true };
  return { score, capped: false };
}
