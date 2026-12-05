// Loudness levelling for synthesized speech (Kokoro and Kitten). Each voice
// comes out of its model at a different level, so every line is scaled to the
// same speech loudness before it plays: the power of the voiced 20ms frames
// (silence and breaths gated out) is brought to TARGET_RMS, and the gain is
// capped so the loudest sample stays under PEAK_CEIL.
const TARGET_RMS = 0.1;   // -20 dBFS RMS on voiced frames
const PEAK_CEIL = 0.9;
const GATE = 0.0056;      // frames quieter than about -45 dBFS count as silence
const MIN_GAIN = 0.25, MAX_GAIN = 8;

export function speechGain(pcm, sampleRate) {
  if (!pcm || !pcm.length) return 1;
  const frame = Math.max(1, Math.round(sampleRate * 0.02));
  let voicedPower = 0, voicedFrames = 0, peak = 0;
  for (let i = 0; i < pcm.length; i += frame) {
    const end = Math.min(pcm.length, i + frame);
    let p = 0;
    for (let k = i; k < end; k++) {
      const v = pcm[k];
      p += v * v;
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
    }
    p /= end - i;
    if (p > GATE * GATE) { voicedPower += p; voicedFrames++; }
  }
  if (!voicedFrames || peak === 0) return 1;
  const rms = Math.sqrt(voicedPower / voicedFrames);
  const g = Math.min(TARGET_RMS / rms, PEAK_CEIL / peak);
  return Math.max(MIN_GAIN, Math.min(MAX_GAIN, g));
}
