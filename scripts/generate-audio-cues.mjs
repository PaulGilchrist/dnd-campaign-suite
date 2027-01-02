// @maintained-by-ai
// Roadmap Item 10 (sensory cues): deterministic synthesizer for the whole
// audio-cue pack in public/audio/. Rerunning reproduces BYTE-IDENTICAL files —
// every "random" number comes from a seeded LCG (no Math.random), every
// oscillator is plain math, and the wind loop is a sum of T-periodic
// harmonics so its seam is exact. Owner ruling 2026-11-19: locally-served
// synthesized cues, no licensing/network dependency.
//
// Format recipe (kept tiny on purpose): mono, 16-bit PCM, 22050 Hz, one WAV
// per cue, ≤1 s per one-shot (≤1.5 s for the two ceremonial cues — levelup
// and player-death; 6 s for the weather beds, the only loops). All output is
// peak-normalized per cue with a headroom target, so relative cue loudness is
// set by the target column below, not by luck.
//
// Cue inventory (also documented in public/audio/README.md):
//   crit.wav          heavy DOUBLE thud — two stacked hit-style impacts, 2×
//                     the duration of hit and the pack's loudest one-shot
//   hit.wav           short low thud (150→55 Hz pitch-drop + noise transient,
//                     normalized under crit so a crit reads louder)
//   miss.wav          dull descending filtered-noise whoosh (quiet)
//   fumble.wav        dissonant low buzz wobble (110/116.5 Hz beat pair)
//   heal.wav          soft high bell shimmer (G5/B5/D6 staggered decay)
//   levelup.wav       brass fanfare — fast C5-E5-G5 run into a sustained,
//                     vibrato'd C-major chord with a high sparkle tail
//   save-success.wav  bright quick two-note ping (C6→G6 bell, quiet)
//   save-failure.wav  dull low descending thud (180→70 Hz slide, quiet)
//   monster-death.wav collapsing drop — saw growl 180→35 Hz + noise wash
//   player-down.wav   soft falling minor-fourth bells (D5→A4, quiet/sad)
//   player-death.wav  slow funeral knell — A3/C4 minor-third bell tolls
//   combat-start.wav  two-note horn call (D4→A4) into a sustained tail (G1)
//   damage-taken.wav  soft dull body-thud, QUIETER than hit (G2)
//   spell-cast.wav    airy filtered-noise swell + high sparkle pair (G3)
//   concentration-break.wav glassy descending detuned pair, E6→B5 wobble (G4)
//   victory.wav       C5-E5-G5-C6 run into a sustained vibrato'd chord (G5,
//                     ceremonial tier)
//   summon.wav        rising mystical sweep 120→480 Hz + shimmer (G6)
//   condition.wav     soft single mid bell, A5 slight bend (G7, quiet tier)
//   rest.wav          gentle F4→C5 calm cadence (G8)
//   quest-complete.wav bright confirming C6-E6 arpeggio sparkle (G9)
//   weather-wind.wav    high-wind bed (harmonics of exactly 6 s)
//   weather-birds.wav   clear-sky bed — bird chirps over a hushed wind floor
//   weather-soft.wav    soft-wind bed (cloudy/fog/mist) — dark, gentle wind
//   weather-rain.wav    rain bed — broadband hiss + droplet pings
//   weather-storm.wav   storm bed — heavier rain + rolling thunder rumbles
//   weather-snow.wav    snow bed — muffled, very dark wind
//   weather-extreme.wav extreme bed — intense storm (gale wind + driving rain
//                       + frequent thunder); the pack's loudest bed
//
// Usage: node scripts/generate-audio-cues.mjs

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SAMPLE_RATE = 22050;
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'audio');

// ── Deterministic PRNG (mulberry32) — seeded per cue so noise content is
// reproducible byte-for-byte across runs and platforms (pure fround math).
function makeRng(seed) {
    let a = seed >>> 0;
    return function next() {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// ── WAV encoder: RIFF header + 16-bit PCM mono, little-endian.
function encodeWav(samples) {
    const bytesPerSample = 2;
    const dataSize = samples.length * bytesPerSample;
    const buffer = Buffer.alloc(44 + dataSize);
    buffer.write('RIFF', 0);
    buffer.writeUInt32LE(36 + dataSize, 4);
    buffer.write('WAVE', 8);
    buffer.write('fmt ', 12);
    buffer.writeUInt32LE(16, 16);              // fmt chunk size
    buffer.writeUInt16LE(1, 20);               // PCM
    buffer.writeUInt16LE(1, 22);               // mono
    buffer.writeUInt32LE(SAMPLE_RATE, 24);
    buffer.writeUInt32LE(SAMPLE_RATE * bytesPerSample, 28); // byte rate
    buffer.writeUInt16LE(bytesPerSample, 32);  // block align
    buffer.writeUInt16LE(16, 34);              // bits per sample
    buffer.write('data', 36);
    buffer.writeUInt32LE(dataSize, 40);
    for (let i = 0; i < samples.length; i++) {
        const clamped = Math.max(-1, Math.min(1, samples[i]));
        buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
    }
    return buffer;
}

// Peak-normalize to `target` so each cue lands at its authored loudness.
function normalize(samples, target) {
    let peak = 0;
    for (const s of samples) peak = Math.max(peak, Math.abs(s));
    if (peak === 0) return samples;
    const gain = target / peak;
    return samples.map(s => s * gain);
}

function seconds(n) {
    return Math.round(SAMPLE_RATE * n);
}

// One-pole low-pass over a noise source (stateful — fine for our one-pass use).
function lowpassNoise(rng, count, cutoffFn) {
    const out = new Float64Array(count);
    let y = 0;
    for (let i = 0; i < count; i++) {
        const a = cutoffFn(i / SAMPLE_RATE);
        y += a * ((rng() * 2 - 1) - y);
        out[i] = y;
    }
    return out;
}

// ── Cue builders ──────────────────────────────────────────────────────────

// hit: short thud — fast pitch-drop low sine plus a 40 ms noise transient.
// Normalized at 0.7 (was 0.9) so crit can read as a genuine 2× louder
// impact without clipping.
function buildHit() {
    const n = seconds(0.22);
    const rng = makeRng(0x4817);
    const out = new Float64Array(n);
    let phase = 0;
    for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const freq = 55 + 95 * Math.exp(-t * 18);
        phase += (2 * Math.PI * freq) / SAMPLE_RATE;
        const env = Math.exp(-t * 20);
        const noiseEnv = t < 0.04 ? Math.exp(-t * 90) : 0;
        out[i] = Math.sin(phase) * env * 0.85 + (rng() * 2 - 1) * noiseEnv * 0.5;
    }
    return normalize(out, 0.7);
}

// crit: a HIT, hit harder — the same thud body as hit.wav stacked as a
// DOUBLE impact (second blow 60 ms later, heavier and deeper: the audible
// twin of doubled damage dice). Exactly 2× hit's length, normalized to full
// scale (the pack's loudest cue), so it is longer AND louder than a plain hit.
function buildCrit() {
    const n = seconds(0.44);
    const rng = makeRng(0xc112);
    const out = new Float64Array(n);
    const impacts = [
        { start: 0, f0: 165, f1: 55, drop: 18, decay: 16, noise: 0.6, gain: 1.0 },
        { start: 0.06, f0: 150, f1: 48, drop: 16, decay: 12, noise: 0.55, gain: 1.15 },
    ];
    for (const imp of impacts) {
        let phase = 0;
        for (let i = Math.floor(imp.start * SAMPLE_RATE); i < n; i++) {
            const t = i / SAMPLE_RATE - imp.start;
            const freq = imp.f1 + (imp.f0 - imp.f1) * Math.exp(-t * imp.drop);
            phase += (2 * Math.PI * freq) / SAMPLE_RATE;
            const env = Math.exp(-t * imp.decay) * (1 - Math.exp(-t * 300));
            const noiseEnv = t < 0.05 ? Math.exp(-t * 80) : 0;
            out[i] += (Math.sin(phase) * env
                + (rng() * 2 - 1) * noiseEnv * imp.noise) * imp.gain * 0.6;
        }
    }
    return normalize(out, 1.0);
}

// miss: dull descending whoosh — low-passed noise whose cutoff slides down,
// quiet on purpose (a miss should never out-shout a hit).
function buildMiss() {
    const n = seconds(0.3);
    const rng = makeRng(0x055);
    const noise = lowpassNoise(rng, n, t => Math.max(0.03, 0.35 - t * 0.9));
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const env = Math.sin(Math.PI * (t / 0.3)) ** 2;
        out[i] = noise[i] * env * 3;
    }
    return normalize(out, 0.45);
}

// fumble: dissonant low buzz — a slightly detuned pair beating against its
// own fifth, with a 6 Hz wobble.
function buildFumble() {
    const n = seconds(0.45);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const tremolo = 1 - 0.35 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 6 * t));
        const env = Math.exp(-t * 5.5) * (1 - Math.exp(-t * 200));
        const body = Math.sin(2 * Math.PI * 110 * t)
            + Math.sin(2 * Math.PI * 116.5 * t)
            + 0.6 * Math.sin(2 * Math.PI * 165.3 * t)
            + 0.25 * Math.sin(2 * Math.PI * 220 * t);
        out[i] = body * tremolo * env * 0.4;
    }
    return normalize(out, 0.75);
}

// heal: soft shimmer — three staggered high bell tones (G5/B5/D6), slow-ish
// attack, long decay, quiet shimmer harmonic.
function buildHeal() {
    const notes = [784, 987.77, 1174.66];
    const n = seconds(0.7);
    const out = new Float64Array(n);
    notes.forEach((freq, idx) => {
        const start = idx * 0.12;
        for (let i = Math.floor(start * SAMPLE_RATE); i < n; i++) {
            const t = i / SAMPLE_RATE - start;
            if (t > 0.55) break;
            const env = Math.exp(-t * 5) * (1 - Math.exp(-t * 80));
            out[i] += (Math.sin(2 * Math.PI * freq * t)
                + 0.25 * Math.sin(2 * Math.PI * freq * 3 * t) * Math.exp(-t * 10)) * env * 0.6;
        }
    });
    return normalize(out, 0.55);
}

// levelup: triumphant brass fanfare — a fast C5–E5–G5 run landing on a
// sustained, vibrato'd C-major chord (C4 C5 E5 G5 C6) with a high sparkle
// shimmer. Deliberately brass-voiced (harmonic stack, fast attack) to keep it
// a world away from heal.wav's soft staggered sine bells.
function buildLevelUp() {
    const n = seconds(1.3);
    const out = new Float64Array(n);
    // Weighted harmonic stack ≈ muted brass.
    const brass = (freq, t, vib) => {
        const f = freq * (1 + vib * Math.sin(2 * Math.PI * 5.5 * t));
        const partials = [1, 0.55, 0.38, 0.26, 0.16, 0.1];
        let s = 0;
        for (let h = 0; h < partials.length; h++) {
            s += partials[h] * Math.sin(2 * Math.PI * f * (h + 1) * t);
        }
        return s;
    };
    const run = [523.25, 659.25, 783.99];
    const runStarts = [0, 0.09, 0.18];
    run.forEach((freq, idx) => {
        for (let i = Math.floor(runStarts[idx] * SAMPLE_RATE); i < n; i++) {
            const t = i / SAMPLE_RATE - runStarts[idx];
            if (t > 0.16) break;
            const env = Math.exp(-t * 22) * (1 - Math.exp(-t * 400));
            out[i] += brass(freq, t, 0) * env * 0.5;
        }
    });
    const chordStart = 0.3;
    const chord = [261.63, 523.25, 659.25, 783.99, 1046.5];
    const fade = seconds(0.03);
    for (let i = Math.floor(chordStart * SAMPLE_RATE); i < n; i++) {
        const t = i / SAMPLE_RATE - chordStart;
        const env = (1 - Math.exp(-t * 18)) * Math.exp(-t * 3.5)
            * Math.min(1, (n - i) / fade);
        let s = 0;
        for (const freq of chord) s += brass(freq, t, 0.004);
        out[i] += s * env * 0.16;
        out[i] += Math.sin(2 * Math.PI * 2093 * t) * env * 0.05
            * (0.5 + 0.5 * Math.sin(2 * Math.PI * 7 * t));
    }
    return normalize(out, 0.95);
}

// save-success: bright quick ping — two fast rising bell notes (C6→G6) with
// a shimmer partial, short and quiet so a failed-save AoE volley of pings
// never shouts over the attack lane.
function buildSaveSuccess() {
    const notes = [1046.5, 1568];
    const n = seconds(0.28);
    const out = new Float64Array(n);
    notes.forEach((freq, idx) => {
        const start = idx * 0.07;
        for (let i = Math.floor(start * SAMPLE_RATE); i < n; i++) {
            const t = i / SAMPLE_RATE - start;
            if (t > 0.2) break;
            const env = Math.exp(-t * 16) * (1 - Math.exp(-t * 500));
            out[i] += (Math.sin(2 * Math.PI * freq * t)
                + 0.3 * Math.sin(2 * Math.PI * freq * 2.76 * t) * Math.exp(-t * 25)) * env * 0.6;
        }
    });
    return normalize(out, 0.6);
}

// save-failure: dull low descending thud — a short pitch-slide (180→70 Hz)
// with a beating detuned twin, heavily damped. Quiet per the miss doctrine:
// it marks the moment without out-shouting the damage that follows.
function buildSaveFailure() {
    const n = seconds(0.35);
    const out = new Float64Array(n);
    let phase = 0;
    for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const freq = 70 + 110 * Math.exp(-t * 14);
        phase += (2 * Math.PI * freq) / SAMPLE_RATE;
        const env = Math.exp(-t * 9) * (1 - Math.exp(-t * 250));
        out[i] = (Math.sin(phase) + 0.7 * Math.sin(phase * 1.03)) * env * 0.7;
    }
    return normalize(out, 0.55);
}

// monster-death: a collapsing drop — a harmonically-rich growl sliding
// 180→35 Hz while a low-passed noise wash drains away under it. Reads as the
// body hitting the ground.
function buildMonsterDeath() {
    const n = seconds(0.6);
    const rng = makeRng(0xd347);
    const noise = lowpassNoise(rng, n, t => Math.max(0.05, 0.3 - t * 0.45));
    const out = new Float64Array(n);
    let phase = 0;
    for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const freq = 35 + 145 * Math.exp(-t * 7);
        phase += (2 * Math.PI * freq) / SAMPLE_RATE;
        const env = Math.exp(-t * 5) * (1 - Math.exp(-t * 150));
        const wobble = 1 + 0.25 * Math.sin(2 * Math.PI * 9 * t);
        const growl = (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.25 * Math.sin(3 * phase)) * wobble;
        out[i] = growl * env * 0.55 + noise[i] * env * 1.6;
    }
    return normalize(out, 0.85);
}

// player-down: soft, sad — two gentle low bells falling a fourth (D5→A4),
// slow-attack and quiet: an alarm the table should feel, not flinch at.
function buildPlayerDown() {
    const notes = [587.33, 440];
    const n = seconds(0.7);
    const out = new Float64Array(n);
    notes.forEach((freq, idx) => {
        const start = idx * 0.22;
        for (let i = Math.floor(start * SAMPLE_RATE); i < n; i++) {
            const t = i / SAMPLE_RATE - start;
            if (t > 0.45) break;
            const env = Math.exp(-t * 6) * (1 - Math.exp(-t * 60));
            out[i] += (Math.sin(2 * Math.PI * freq * t)
                + 0.2 * Math.sin(2 * Math.PI * freq * 2.76 * t) * Math.exp(-t * 12)) * env * 0.55;
        }
    });
    return normalize(out, 0.45);
}

// player-death: a slow funeral knell — two bell tolls a minor third apart
// (A3, C4) with inharmonic bell partials and a low drone under the second.
// The saddest, heaviest cue in the pack.
function buildPlayerDeath() {
    const n = seconds(1.4);
    const tolls = [
        { start: 0, freq: 220 },
        { start: 0.45, freq: 261.63 },
    ];
    const out = new Float64Array(n);
    for (const toll of tolls) {
        for (let i = Math.floor(toll.start * SAMPLE_RATE); i < n; i++) {
            const t = i / SAMPLE_RATE - toll.start;
            if (t > 0.95) break;
            const env = Math.exp(-t * 3.2) * (1 - Math.exp(-t * 200));
            out[i] += (Math.sin(2 * Math.PI * toll.freq * t)
                + 0.45 * Math.sin(2 * Math.PI * toll.freq * 2.76 * t) * Math.exp(-t * 5)
                + 0.2 * Math.sin(2 * Math.PI * toll.freq * 5.4 * t) * Math.exp(-t * 9)) * env * 0.6;
        }
    }
    const fade = seconds(0.04);
    const droneStart = 0.45;
    for (let i = Math.floor(droneStart * SAMPLE_RATE); i < n; i++) {
        const t = i / SAMPLE_RATE - droneStart;
        const env = Math.exp(-t * 2.8) * (1 - Math.exp(-t * 40))
            * Math.min(1, (n - i) / fade);
        out[i] += Math.sin(2 * Math.PI * 110 * t) * env * 0.35;
    }
    return normalize(out, 0.9);
}

// ── Shared seamless-bed helpers (weather family, owner ruling 2026-12-10) ──
//
// Every weather bed is a 6 s T-periodic waveform: harmonic beds sum
// sinusoids at INTEGER harmonics of 1/T (exactly periodic, seam-free);
// noise beds tail-fold (below); event layers (droplets, rumbles, chirps)
// fit entirely inside the loop with envelopes that end at exact zero. The
// sum of T-periodic pieces is T-periodic, so every bed loops with no seam
// and needs no crossfade.

// Wind-like harmonic bed: sinusoids at integer harmonics of 1/T (T = 6 s)
// with a 1/f^tilt pink-ish amplitude tilt and gust modulation from the same
// T-periodic family (integer cycles per loop). buildWeatherLoop delegates
// with its original 2026-11-19 parameters — the RNG draw order (amp then
// phase per harmonic, then phase per gust, in list order) is byte-pinned,
// so weather-wind.wav regenerates identically.
function windHarmonics(seed, { tilt, capHz, base, gusts }) {
    const T = 6;
    const n = seconds(T);
    const rng = makeRng(seed);
    const harmonics = [];
    const maxK = Math.floor(capHz * T); // k such that k/T ≤ capHz
    for (let k = 1; k <= maxK; k++) {
        const freq = k / T;
        const amp = (1 / Math.pow(freq, tilt)) * (0.55 + 0.45 * rng());
        harmonics.push({ freq, amp, phase: rng() * 2 * Math.PI });
    }
    const gustRows = gusts.map(({ cycles, depth }) => ({ cycles, depth, phase: rng() * 2 * Math.PI }));
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        let sum = 0;
        for (const h of harmonics) sum += h.amp * Math.sin(2 * Math.PI * h.freq * t + h.phase);
        let mod = base;
        for (const g of gustRows) mod += g.depth * Math.sin(2 * Math.PI * (g.cycles / T) * t + g.phase);
        out[i] = sum * mod;
    }
    return out;
}

// weather-wind: the original seamless wind bed (2026-11-19) — high-wind
// condition. Amplitudes follow a 1/f^0.9 pink-ish tilt (wind energy
// concentrated low) with T-periodic gusts; normalized well under the
// one-shot cues. Byte-identical across reruns (seed 0xbeef, pinned draw
// order — see windHarmonics).
function buildWeatherLoop() {
    return normalize(windHarmonics(0xbeef, {
        tilt: 0.9,
        capHz: 440,
        base: 0.75,
        gusts: [
            { cycles: 1, depth: 0.22 },
            { cycles: 2, depth: 0.12 },
            { cycles: 5, depth: 0.07 },
        ],
    }), 0.5);
}

// Seamless COLORED-noise bed via TAIL-FOLD: filter n+w white-noise samples
// with a one-pole low-pass (coefficient a), then fold the w-sample tail into
// the head with a linear crossfade — out[0] continues the y-stream exactly
// where out[n-1] left off (adjacent stream samples), so the loop point is
// seam-free for ANY noise color (a plain n-sample noise loop clicks on
// pink/brown beds). O(n), no FFT.
function noiseBedLoop(rng, n, w, a) {
    const total = n + w;
    const y = new Float64Array(total);
    let state = 0;
    for (let i = 0; i < total; i++) {
        state += a * ((rng() * 2 - 1) - state);
        y[i] = state;
    }
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        if (i >= w) out[i] = y[i];
        else out[i] = y[n + i] * (1 - i / w) + y[i] * (i / w);
    }
    return out;
}

// Rain droplet pings: short decaying sine sweeps (1.2–3.8 kHz, fast attack),
// each fit ENTIRELY inside the loop with a 4 ms end-fade to exact zero — the
// additive layer never crosses the seam.
function addRainDrops(out, rng, count) {
    const n = out.length;
    const T = n / SAMPLE_RATE;
    for (let d = 0; d < count; d++) {
        const dur = 0.02 + rng() * 0.03; // 20–50 ms
        const start = rng() * (T - dur - 0.02);
        const f0 = 1200 + rng() * 2600;
        const f1 = f0 * (0.72 + rng() * 0.5);
        // Drops are ACCENTS over the hiss body, never the peak-setter —
        // the bed reads as rain (hiss) with patter on top, not as pings.
        const amp = 0.1 + rng() * 0.2;
        const startI = Math.floor(start * SAMPLE_RATE);
        const lenI = Math.min(Math.floor(dur * SAMPLE_RATE), n - startI);
        const fadeI = Math.max(1, Math.floor(0.004 * SAMPLE_RATE));
        let phase = 0;
        for (let i = 0; i < lenI; i++) {
            const t = i / SAMPLE_RATE;
            const freq = f0 + (f1 - f0) * (t / dur);
            phase += (2 * Math.PI * freq) / SAMPLE_RATE;
            const env = (1 - Math.exp(-t * 500)) * Math.exp(-t * 80) * Math.min(1, (lenI - i) / fadeI);
            out[startI + i] += Math.sin(phase) * env * amp;
        }
    }
}

// Thunder rumbles: start slots stratified across the loop, each a dark
// one-pole noise burst with a slowly pitch-dropping sub-sine body, fast
// attack / slow decay and a 100 ms end-fade; the tail is clamped so no
// rumble ever crosses the seam.
function addThunderRumbles(out, rng, count) {
    const n = out.length;
    const T = n / SAMPLE_RATE;
    const slot = (T - 0.6) / count;
    const fadeI = Math.floor(0.1 * SAMPLE_RATE);
    for (let r = 0; r < count; r++) {
        const start = 0.3 + r * slot + rng() * Math.max(0.05, slot - 0.4);
        const tail = Math.min(1.5 + rng() * 0.9, T - start - 0.15);
        const amp = 0.6 + rng() * 0.4;
        const decayRate = 1.6 + rng() * 1.3;
        const subFreq = 36 + rng() * 20;
        const startI = Math.floor(start * SAMPLE_RATE);
        const lenI = Math.min(Math.floor(tail * SAMPLE_RATE), n - startI);
        let noiseState = 0;
        let phase = 0;
        for (let i = 0; i < lenI; i++) {
            const t = i / SAMPLE_RATE;
            noiseState += 0.03 * ((rng() * 2 - 1) - noiseState);
            const env = (1 - Math.exp(-t * 20)) * Math.exp(-t * decayRate) * Math.min(1, (lenI - i) / fadeI);
            const freq = subFreq * (1 - 0.3 * (t / tail));
            phase += (2 * Math.PI * freq) / SAMPLE_RATE;
            out[startI + i] += (noiseState * 3.5 + Math.sin(phase) * 0.45) * env * amp;
        }
    }
}

// Bird chirps: 2–4 note frequency sweeps per chirp (sin² envelope — zero at
// both ends), short gaps between notes, whole chirps fit inside the loop
// (never crossing the seam).
function addBirdChirps(out, rng, count) {
    const n = out.length;
    const T = n / SAMPLE_RATE;
    for (let c = 0; c < count; c++) {
        let cursor = 0.1 + rng() * (T - 1.0);
        const notes = 2 + Math.floor(rng() * 3);
        for (let m = 0; m < notes; m++) {
            const dur = 0.03 + rng() * 0.06;
            const f0 = 2100 + rng() * 2400;
            const f1 = f0 + (rng() < 0.5 ? -1 : 1) * (400 + rng() * 1400);
            const amp = 0.28 + rng() * 0.34;
            const startI = Math.floor(cursor * SAMPLE_RATE);
            const lenI = Math.min(Math.floor(dur * SAMPLE_RATE), n - startI);
            if (lenI <= 0) break;
            let phase = 0;
            for (let i = 0; i < lenI; i++) {
                const t = i / SAMPLE_RATE;
                const freq = f0 + (f1 - f0) * (t / dur);
                phase += (2 * Math.PI * freq) / SAMPLE_RATE;
                const env = Math.sin(Math.PI * (i / lenI)) ** 2;
                out[startI + i] += Math.sin(phase) * env * amp;
            }
            cursor += dur + 0.02 + rng() * 0.06;
            if (cursor > T - 0.15) break;
        }
    }
}

// Mix a normalized floor bed with additive event layers and normalize the
// whole to the bed's authored loudness target (one helper so every bed's
// floor/event ratio is deliberate, not accidental).
function finishBed(floor, target, ...eventPasses) {
    const out = floor.slice();
    for (const pass of eventPasses) pass(out);
    return normalize(out, target);
}

// ── Weather beds (owner ruling 2026-12-10 — one bed per weather condition;
// see WEATHER_SOUND_KEYS in src/components/hex-map/weatherConditions.js) ──

// weather-birds: CLEAR skies — bird chirps over a hushed wind floor. The
// owner ruling supersedes the old "clear is silent" law: the eye sees no
// overlay on clear, but the ear hears the world.
function buildBirdsBed() {
    const n = seconds(6);
    const wind = windHarmonics(0x817d5, { tilt: 1.3, capHz: 240, base: 0.8, gusts: [{ cycles: 1, depth: 0.12 }] });
    const air = noiseBedLoop(makeRng(0x817d6), n, seconds(0.6), 0.08);
    const floor = new Float64Array(n);
    for (let i = 0; i < n; i++) floor[i] = wind[i] * 0.5 + air[i] * 0.9;
    return finishBed(normalize(floor, 0.3), 0.42, (out) => addBirdChirps(out, makeRng(0x817d7), 18));
}

// weather-soft: soft wind for cloudy/fog/mist — dark, gentle, no events.
function buildSoftWindBed() {
    const n = seconds(6);
    const wind = windHarmonics(0x5f1c3, { tilt: 1.25, capHz: 300, base: 0.78, gusts: [{ cycles: 1, depth: 0.18 }, { cycles: 3, depth: 0.08 }] });
    const air = noiseBedLoop(makeRng(0x5f1c4), n, seconds(0.6), 0.06);
    const floor = new Float64Array(n);
    for (let i = 0; i < n; i++) floor[i] = wind[i] * 0.7 + air[i] * 0.35;
    return normalize(floor, 0.38);
}

// weather-rain: rain — broadband hiss over a low pattering body, plus
// droplet pings.
function buildRainBed() {
    const n = seconds(6);
    const rng = makeRng(0x9a11e);
    const hiss = noiseBedLoop(rng, n, seconds(0.6), 0.65);
    const low = noiseBedLoop(rng, n, seconds(0.6), 0.12);
    const floor = new Float64Array(n);
    for (let i = 0; i < n; i++) floor[i] = hiss[i] * 0.8 + low[i] * 0.35;
    return finishBed(normalize(floor, 0.38), 0.46, (out) => addRainDrops(out, makeRng(0x9a11f), 55));
}

// weather-storm: thunderstorm — heavier rain (denser drops) + rolling
// thunder rumbles.
function buildStormBed() {
    const n = seconds(6);
    const rng = makeRng(0x7c0b5);
    const hiss = noiseBedLoop(rng, n, seconds(0.6), 0.6);
    const low = noiseBedLoop(rng, n, seconds(0.6), 0.1);
    const floor = new Float64Array(n);
    for (let i = 0; i < n; i++) floor[i] = hiss[i] * 0.85 + low[i] * 0.4;
    return finishBed(normalize(floor, 0.4), 0.56,
        (out) => addRainDrops(out, makeRng(0x7c0b6), 70),
        (out) => addThunderRumbles(out, makeRng(0x7c0b7), 3));
}

// weather-snow: snowfall — muffled, very dark wind (low cap, slow gusts).
function buildSnowBed() {
    const n = seconds(6);
    const wind = windHarmonics(0x5e0fa, { tilt: 1.6, capHz: 140, base: 0.82, gusts: [{ cycles: 1, depth: 0.1 }] });
    const air = noiseBedLoop(makeRng(0x5e0fb), n, seconds(0.6), 0.03);
    const floor = new Float64Array(n);
    for (let i = 0; i < n; i++) floor[i] = wind[i] * 0.7 + air[i] * 0.3;
    return normalize(floor, 0.32);
}

// weather-extreme: blizzard/sandstorm — the pack's loudest bed: gale wind
// + driving rain + frequent thunder.
function buildExtremeBed() {
    const n = seconds(6);
    const rng = makeRng(0x3e7a1);
    const wind = windHarmonics(0x3e7a2, { tilt: 0.85, capHz: 440, base: 0.68, gusts: [{ cycles: 1, depth: 0.3 }, { cycles: 2, depth: 0.18 }, { cycles: 4, depth: 0.1 }] });
    const hiss = noiseBedLoop(rng, n, seconds(0.6), 0.6);
    const low = noiseBedLoop(rng, n, seconds(0.6), 0.09);
    const floor = new Float64Array(n);
    for (let i = 0; i < n; i++) floor[i] = wind[i] * 0.9 + hiss[i] * 0.6 + low[i] * 0.45;
    return finishBed(normalize(floor, 0.5), 0.62,
        (out) => addRainDrops(out, makeRng(0x3e7a3), 80),
        (out) => addThunderRumbles(out, makeRng(0x3e7a4), 4));
}

// ── G1–G9 cue pack (owner pick 2027-01-02 — the SOUND-VIEW build) ──────────
// combat-start: a two-note horn call (D4→A4) into a sustained tail — the
// table's biggest moment; loud but under the ceremonial tier.
function buildCombatStart() {
    const notes = [293.66, 440.0];
    const n = seconds(0.9);
    const out = new Float64Array(n);
    notes.forEach((freq, idx) => {
        const start = idx * 0.16;
        for (let i = Math.floor(start * SAMPLE_RATE); i < n; i++) {
            const t = i / SAMPLE_RATE - start;
            const hold = idx === 1 ? 0.6 : 0.22;
            if (t > hold) break;
            const env = Math.exp(-t * 3.2) * (1 - Math.exp(-t * 300));
            out[i] += (Math.sin(2 * Math.PI * freq * t)
                + 0.35 * Math.sin(2 * Math.PI * freq * 2 * t) * Math.exp(-t * 8)
                + 0.18 * Math.sin(2 * Math.PI * freq * 3.01 * t) * Math.exp(-t * 12)) * env * 0.55;
        }
    });
    return normalize(out, 0.72);
}

// damage-taken: a soft dull body-thud (95→58 Hz slide + one noise tap) —
// QUIETER than hit by doctrine: the attacker already heard the outcome cue;
// this is the target-side acknowledgment only.
function buildDamageTaken() {
    const n = seconds(0.22);
    const out = new Float64Array(n);
    const rng = makeRng(0x51a01);
    for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const f = 95 - 37 * Math.min(1, t / 0.16);
        const env = Math.exp(-t * 14) * (1 - Math.exp(-t * 400));
        out[i] = Math.sin(2 * Math.PI * f * t) * env * 0.8 + (rng() * 2 - 1) * Math.exp(-t * 60) * 0.12;
    }
    return normalize(out, 0.42);
}

// spell-cast: an airy filtered-noise swell with a high sparkle pair (G5/B5) —
// the cast moment without shouting over the dice that follow.
function buildSpellCast() {
    const n = seconds(0.45);
    const out = new Float64Array(n);
    const rng = makeRng(0x51a02);
    let lp = 0;
    for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const swell = Math.sin(Math.PI * Math.min(1, t / 0.3));
        lp += ((rng() * 2 - 1) - lp) * 0.12;
        out[i] = lp * swell * 0.5;
    }
    [784, 987.77].forEach((freq, idx) => {
        const start = 0.1 + idx * 0.08;
        for (let i = Math.floor(start * SAMPLE_RATE); i < n; i++) {
            const t = i / SAMPLE_RATE - start;
            if (t > 0.24) break;
            const env = Math.exp(-t * 13) * (1 - Math.exp(-t * 400));
            out[i] += Math.sin(2 * Math.PI * freq * t) * env * 0.3;
        }
    });
    return normalize(out, 0.5);
}

// concentration-break: a glassy descending detuned pair (E6→B5 wobble) — the
// snap of a focus lost; mid-loud, unmistakable against the bed.
function buildConcentrationBreak() {
    const notes = [1318.5, 987.77];
    const n = seconds(0.5);
    const out = new Float64Array(n);
    notes.forEach((freq, idx) => {
        const start = idx * 0.12;
        for (let i = Math.floor(start * SAMPLE_RATE); i < n; i++) {
            const t = i / SAMPLE_RATE - start;
            if (t > 0.3) break;
            const wobble = 1 + 0.02 * Math.sin(2 * Math.PI * 9 * t);
            const env = Math.exp(-t * 10) * (1 - Math.exp(-t * 350));
            out[i] += (Math.sin(2 * Math.PI * freq * wobble * t)
                + 0.4 * Math.sin(2 * Math.PI * freq * 1.414 * t) * Math.exp(-t * 18)) * env * 0.5;
        }
    });
    return normalize(out, 0.62);
}

// victory: the ceremonial tier — a C5-E5-G5-C6 run into a sustained vibrato'd
// C-major chord with a sparkle tail (the levelup family's sibling).
function buildVictory() {
    const n = seconds(1.4);
    const out = new Float64Array(n);
    const run = [523.25, 659.25, 783.99, 1046.5];
    run.forEach((freq, idx) => {
        const start = idx * 0.11;
        for (let i = Math.floor(start * SAMPLE_RATE); i < n; i++) {
            const t = i / SAMPLE_RATE - start;
            if (t > 0.3) break;
            const env = Math.exp(-t * 9) * (1 - Math.exp(-t * 300));
            out[i] += (Math.sin(2 * Math.PI * freq * t) + 0.3 * Math.sin(2 * Math.PI * freq * 2 * t)) * env * 0.5;
        }
    });
    const chordStart = 0.44;
    [523.25, 659.25, 783.99].forEach((freq) => {
        for (let i = Math.floor(chordStart * SAMPLE_RATE); i < n; i++) {
            const t = i / SAMPLE_RATE - chordStart;
            const env = Math.exp(-t * 1.6) * (1 - Math.exp(-t * 60));
            const vib = 1 + 0.004 * Math.sin(2 * Math.PI * 5.5 * t);
            out[i] += Math.sin(2 * Math.PI * freq * vib * t) * env * 0.3;
        }
    });
    const rng = makeRng(0x51a03);
    for (let k = 0; k < 5; k++) {
        const start = 0.6 + rng() * 0.5;
        const freq = 2093 + rng() * 800;
        for (let i = Math.floor(start * SAMPLE_RATE); i < n; i++) {
            const t = i / SAMPLE_RATE - start;
            if (t > 0.12) break;
            out[i] += Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 30) * 0.08;
        }
    }
    return normalize(out, 0.75);
}

// summon: a rising mystical sweep (120→480 Hz saw-ish growl) with a shimmer —
// something arrives; mid-loud, collapsed to one hit by the pool guard when a
// whole war-band joins in one batch.
function buildSummon() {
    const n = seconds(0.6);
    const out = new Float64Array(n);
    const rng = makeRng(0x51a04);
    for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const f = 120 + 360 * Math.min(1, t / 0.45);
        const env = Math.sin(Math.PI * Math.min(1, t / 0.55)) * (1 - Math.exp(-t * 40));
        const saw = 2 * ((f * t) % 1) - 1;
        out[i] = (saw * 0.5 + Math.sin(2 * Math.PI * f * t) * 0.5) * env * 0.6
            + (rng() * 2 - 1) * Math.exp(-t * 6) * 0.06;
    }
    for (let i = Math.floor(0.4 * SAMPLE_RATE); i < n; i++) {
        const t = i / SAMPLE_RATE - 0.4;
        out[i] += Math.sin(2 * Math.PI * 1568 * t) * Math.exp(-t * 12) * 0.18;
    }
    return normalize(out, 0.6);
}

// condition: a soft single mid bell (A5, slight downward bend) — the QUIET
// cue of the pack by doctrine: condition events are frequent and must mark
// without machine-gunning the table.
function buildCondition() {
    const n = seconds(0.3);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const f = 880 - 60 * Math.min(1, t / 0.22);
        const env = Math.exp(-t * 11) * (1 - Math.exp(-t * 400));
        out[i] = (Math.sin(2 * Math.PI * f * t)
            + 0.25 * Math.sin(2 * Math.PI * f * 2.76 * t) * Math.exp(-t * 22)) * env * 0.55;
    }
    return normalize(out, 0.45);
}

// rest: a gentle calm cadence (F4→C5 soft bells) — the exhale of a rest taken.
function buildRest() {
    const notes = [349.23, 523.25];
    const n = seconds(0.7);
    const out = new Float64Array(n);
    notes.forEach((freq, idx) => {
        const start = idx * 0.2;
        for (let i = Math.floor(start * SAMPLE_RATE); i < n; i++) {
            const t = i / SAMPLE_RATE - start;
            if (t > 0.42) break;
            const env = Math.exp(-t * 5) * (1 - Math.exp(-t * 200));
            out[i] += (Math.sin(2 * Math.PI * freq * t)
                + 0.2 * Math.sin(2 * Math.PI * freq * 2.76 * t) * Math.exp(-t * 12)) * env * 0.5;
        }
    });
    return normalize(out, 0.5);
}

// quest-complete: a bright confirming arpeggio sparkle (C6-E6) — a milestone
// landed; short and clean, above the quiet tier but not ceremonial.
function buildQuestComplete() {
    const notes = [1046.5, 1318.5];
    const n = seconds(0.5);
    const out = new Float64Array(n);
    notes.forEach((freq, idx) => {
        const start = idx * 0.09;
        for (let i = Math.floor(start * SAMPLE_RATE); i < n; i++) {
            const t = i / SAMPLE_RATE - start;
            if (t > 0.3) break;
            const env = Math.exp(-t * 10) * (1 - Math.exp(-t * 400));
            out[i] += (Math.sin(2 * Math.PI * freq * t)
                + 0.28 * Math.sin(2 * Math.PI * freq * 2.76 * t) * Math.exp(-t * 20)) * env * 0.55;
        }
    });
    return normalize(out, 0.6);
}

// ── Emit ───────────────────────────────────────────────────────────────────
const CUES = [
    ['hit.wav', buildHit()],
    ['crit.wav', buildCrit()],
    ['miss.wav', buildMiss()],
    ['fumble.wav', buildFumble()],
    ['heal.wav', buildHeal()],
    ['levelup.wav', buildLevelUp()],
    ['save-success.wav', buildSaveSuccess()],
    ['save-failure.wav', buildSaveFailure()],
    ['monster-death.wav', buildMonsterDeath()],
    ['player-down.wav', buildPlayerDown()],
    ['player-death.wav', buildPlayerDeath()],
    ['combat-start.wav', buildCombatStart()],
    ['damage-taken.wav', buildDamageTaken()],
    ['spell-cast.wav', buildSpellCast()],
    ['concentration-break.wav', buildConcentrationBreak()],
    ['victory.wav', buildVictory()],
    ['summon.wav', buildSummon()],
    ['condition.wav', buildCondition()],
    ['rest.wav', buildRest()],
    ['quest-complete.wav', buildQuestComplete()],
    ['weather-wind.wav', buildWeatherLoop()],
    ['weather-birds.wav', buildBirdsBed()],
    ['weather-soft.wav', buildSoftWindBed()],
    ['weather-rain.wav', buildRainBed()],
    ['weather-storm.wav', buildStormBed()],
    ['weather-snow.wav', buildSnowBed()],
    ['weather-extreme.wav', buildExtremeBed()],
];

mkdirSync(OUT_DIR, { recursive: true });
for (const [name, samples] of CUES) {
    const wav = encodeWav(samples);
    writeFileSync(join(OUT_DIR, name), wav);
    console.log(`wrote public/audio/${name} (${(wav.length / 1024).toFixed(1)} KB, ${(samples.length / SAMPLE_RATE).toFixed(2)} s)`);
}
console.log(`Done. ${CUES.length} files in ${OUT_DIR} (deterministic — reruns reproduce byte-identical output).`);
