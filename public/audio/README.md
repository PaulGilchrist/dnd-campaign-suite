# Audio cue pack (roadmap Item 10 — sensory cues)

Every file here is **generated** — never hand-edit a WAV. Regenerate the whole
pack with:

```bash
node scripts/generate-audio-cues.mjs
```

The generator is deterministic (seeded PRNG, pure math, no `Math.random`):
reruns reproduce **byte-identical** files. Recipe: mono, 16-bit PCM, 22050 Hz,
peak-normalized per cue; one-shots ≤ 1 s except the three ceremonial cues
(`levelup`, `player-death`, `victory`) which run ≤ 1.5 s; the weather beds are the only
loops (6 s each, seam-free by construction — harmonic beds sum sinusoids at
integer harmonics of 1/6 s, noise beds tail-fold, event layers fit inside the
loop). All synthesis, no samples, no licensing/network dependency (owner
ruling 2026-11-19; the per-condition bed family is owner ruling 2026-12-10).

| File | Length | Role (played by `src/services/ui/audioCues.js`) | Recipe |
|---|---|---|---|
| `hit.wav` | 0.22 s | attack hit — short thud | 150→55 Hz pitch-drop low sine, fast decay, 40 ms noise transient; normalized to 0.7 so crit reads louder |
| `crit.wav` | 0.44 s | critical hit — a HIT, hit harder: double impact | two stacked hit-style thuds (second 60 ms later, heavier/deeper), 2× hit's length, normalized to full scale |
| `miss.wav` | 0.30 s | attack miss — dull descending whoosh (intentionally quiet) | one-pole low-passed noise, cutoff slides down, sin² envelope |
| `fumble.wav` | 0.45 s | natural-1 — dissonant low buzz | detuned 110/116.5 Hz beat pair + fifth, 6 Hz tremolo |
| `heal.wav` | 0.70 s | HP gain floater — soft shimmer | staggered G5/B5/D6 bell tones, slow attack |
| `levelup.wav` | 1.30 s | level-up banner mount — triumphant fanfare | brass-voiced C5–E5–G5 run landing on a sustained vibrato'd C-major chord + sparkle tail (deliberately unlike heal's sine bells) |
| `save-success.wav` | 0.28 s | saving-throw success — bright quick ping (quiet) | two fast rising bell notes C6→G6 with shimmer partial |
| `save-failure.wav` | 0.35 s | saving-throw failure — dull low thud (quiet) | 180→70 Hz pitch slide with detuned beating twin |
| `monster-death.wav` | 0.60 s | monster reduced to 0 HP — collapsing drop | harmonically-rich growl slide 180→35 Hz + low-passed noise wash |
| `player-down.wav` | 0.70 s | player reduced to 0 HP (dying) — soft, sad bells (quiet) | two gentle slow-attack bells falling a fourth, D5→A4 |
| `player-death.wav` | 1.40 s | third failed death save — funeral knell | slow A3/C4 minor-third bell tolls (inharmonic partials) + low drone |
| `combat-start.wav` | 0.90 s | G1 — board fills (encounter started) — horn call | two-note brass-voiced D4→A4 into a sustained vibrato-free tail |
| `damage-taken.wav` | 0.22 s | G2 — non-fatal wound floater (quiet, under hit) | 95→58 Hz body-thud slide + one noise tap |
| `spell-cast.wav` | 0.45 s | G3 — any cast lane's spell row | low-passed noise swell + G5/B5 sparkle pair |
| `concentration-break.wav` | 0.50 s | G4 — concentrationService break-name emitter | glassy descending E6→B5 detuned pair with 9 Hz wobble |
| `victory.wav` | 1.40 s | G5 — victory banner mount (ceremonial tier) | C5-E5-G5-C6 run into a sustained vibrato'd C-major chord + sparkle tail |
| `summon.wav` | 0.60 s | G6 — creature joins (EB join / spawn / summons) | rising 120→480 Hz saw-ish sweep + high shimmer |
| `condition.wav` | 0.30 s | G7 — condition events (quiet tier) | single A5 bell with slight downward bend |
| `rest.wav` | 0.70 s | G8 — short OR long rest completion | gentle F4→C5 slow-attack bell cadence |
| `quest-complete.wav` | 0.50 s | G9 — quest save crossing into 'completed' | bright C6-E6 confirming arpeggio sparkle |
| `weather-wind.wav` | 6.00 s | High Wind condition (loops) | sum of sinusoids at integer harmonics of 1/6 s → exactly periodic, seamless loop, no crossfade needed; 1/f^0.9 pink tilt + T-periodic gust modulation |
| `weather-birds.wav` | 6.00 s | Clear condition — birds/animal bed (loops) | hushed wind floor (1/f^1.3, ≤240 Hz + air noise) under 18 seeded bird chirps (2–4 note sin²-enveloped frequency sweeps, 2.1–6.5 kHz) |
| `weather-soft.wav` | 6.00 s | Cloudy/Fog/Mist conditions — soft wind (loops) | dark wind harmonics (1/f^1.25, ≤300 Hz) + faint air noise, gentle gusts; no events |
| `weather-rain.wav` | 6.00 s | Rain condition (loops) | tail-folded broadband hiss (one-pole ~4 kHz) over a low pattering body + 55 seeded droplet pings (decaying 1.2–3.8 kHz sweeps) |
| `weather-storm.wav` | 6.00 s | Storm condition — rain + thunder (loops) | heavier rain (denser drops) + 3 seeded thunder rumbles (dark noise burst + pitch-dropping sub-sine, stratified starts, seam-clamped tails) |
| `weather-snow.wav` | 6.00 s | Snow condition — muffled wind (loops) | very dark wind (1/f^1.6, ≤140 Hz) + deep air noise, slow gusts; the quietest bed |
| `weather-extreme.wav` | 6.00 s | Extreme condition — intense storm (loops) | gale wind (deep gusts) + driving rain + 4 thunder rumbles; the pack's loudest bed |

These cues are the floaters' audio twins and play **per client** (local files,
per-client volume — see `audioCues.js`). They mix over the YouTube ambience
lane (`MusicPlayer`) without ducking.
