// @maintained-by-ai
// Roadmap Item 10 (sensory cues): the one audio playback lane for short
// combat/celebration WAV cues, the hex-map weather ambience loop, and the
// map-surface ambience beds (owner ruling 2027-01-01). The
// assets are locally-served files in public/audio/ (owner ruling 2026-11-19),
// generated deterministically by scripts/generate-audio-cues.mjs.
//
// Per-client UI settings law (AGENTS "stays local"): ON/OFF + volume are
// display preferences exactly like `theme`/`initiative-tv` — localStorage,
// NEVER the runtime store. TWO volume channels (owner feedback 2027-01-01,
// the on-board audio-mixing ask): `sfx-volume` governs the ONE-SHOT cue lane
// (hit/crit/miss/…/dice-*), `bed-volume` governs the LOOPING ambience beds
// (the `surface-*` + `weather-*` keys) so the bed can be mixed against the
// shared music slider and the narration volume independently. `isBedKey` is
// the ONE predicate deciding the channel per key — no scattered string
// checks. `sfx-enabled` still gates everything. Cue playback itself is
// triggered only at presentation seams that already exist (HpFeedback
// floater, the shared SSE log lane, the level-up banner, mounted hex
// weather); nothing here runs a timer — Audio.loop and element
// .play()/.pause() are browser media APIs, not scheduled game logic.
//
// TOGGLE IMMEDIACY (QA backlog 2027-01-01 — the asymmetry fix): the
// ON/OFF toggle now carries the SAME immediacy as both volume setters.
// OFF silences EVERY live pooled bed in place (no "keeps playing until the
// surface changes" residual); ON resumes the CURRENT wanted bed — the key
// `startLoop` last recorded (`currentBedKey`, the ambience lane's single
// wanted-bed slot, cleared by that key's `stopLoop`) — through the FULL gate
// chain, so no surface remount/navigation is needed and the Sound Owner /
// unlock / pending-want laws re-run verbatim at resume time. The wanted-bed
// record SURVIVES the OFF flip (the host lifecycle owns it: the surface's
// unmount `stopLoop` still clears it, so a bed never resurrects after the
// board is left), and it records even while disabled/locked so a wanted-bed
// change made WHILE muted still resumes on the ON flip.
//
// Unlock model: browsers refuse media playback until the user has interacted
// with the page. The service settles `unlocked` two ways: a one-time `pointerdown` listener armed EAGERLY at module load, and — because SPA
// lazy-loading can make the module EVALUATE after the session's clicks — a
// `navigator.userActivation.hasBeenActive` check on every attempt. A cue
// attempted while still locked fails SILENTLY — no throw, no console noise,
// and one-shots are DISCARDED, never queued (unlock must never blast
// stored-up events). The one honest exception is a LOOP: a startLoop wanted
// while locked is remembered as the CURRENT desired bed and started when the
// unlock lands — the bed reflects live truth (weather is still blowing), not
// a stale event. stopLoop clears the pending want; a different key
// overwrites it.
//
// Machine-gun guard: ONE pooled HTMLAudioElement per cue key. Re-firing the
// same cue restarts that single element (currentTime reset), so a burst of
// identical events in one batch collapses into one audible hit — the
// same-key floor, complemented per ROW by alreadyCued below (the SSE log lane's
// duplicate-delivery guard). No wall-clock throttle anywhere.

import { isSoundOwnerHere } from './soundOwner.js';
import { isMasterMuted } from './soundMaster.js';

// cue key → served URL. public/ is served statically in dev (express + Vite)
// and copied into dist/ by the build, so these paths resolve in both modes.
// The co-located test censuses that every file exists on disk.
export const CUE_URLS = {
    hit: '/audio/hit.wav',
    crit: '/audio/crit.wav',
    miss: '/audio/miss.wav',
    fumble: '/audio/fumble.wav',
    heal: '/audio/heal.wav',
    levelup: '/audio/levelup.wav',
    'save-success': '/audio/save-success.wav',
    'save-failure': '/audio/save-failure.wav',
    'monster-death': '/audio/monster-death.wav',
    'player-down': '/audio/player-down.wav',
    'player-death': '/audio/player-death.wav',
    // G1–G9 cue pack (owner pick 2027-01-02 — the SOUND-VIEW build; see
    // .opencode/plans/sound-audit.md). Deterministically synthesized by
    // scripts/generate-audio-cues.mjs; the relative loudness is the
    // generator's normalize target per cue (damage-taken/condition sit under
    // the hit tier by doctrine — frequent moments mark, never shout).
    'combat-start': '/audio/combat-start.wav',
    'damage-taken': '/audio/damage-taken.wav',
    'spell-cast': '/audio/spell-cast.wav',
    'concentration-break': '/audio/concentration-break.wav',
    'victory': '/audio/victory.wav',
    'summon': '/audio/summon.wav',
    'condition': '/audio/condition.wav',
    'rest': '/audio/rest.wav',
    'quest-complete': '/audio/quest-complete.wav',
    // Weather ambience beds — one looping bed per weather condition (owner
    // ruling 2026-12-10); WEATHER_SOUND_KEYS in weatherConditions.js maps
    // each condition to its bed. All 6 s seamless loops.
    'weather-birds': '/audio/weather-birds.wav',
    'weather-soft': '/audio/weather-soft.wav',
    'weather-rain': '/audio/weather-rain.wav',
    'weather-storm': '/audio/weather-storm.wav',
    'weather-snow': '/audio/weather-snow.wav',
    'weather-wind': '/audio/weather-wind.wav',
    'weather-extreme': '/audio/weather-extreme.wav',
    // Surface ambience beds (owner ruling 2027-01-01 — the audible-ambience
    // carry, ruled dispatchable): ONE looping bed per map surface, played by
    // the SurfaceAmbience host mounted on each board (Map.jsx indoor /
    // SettlementMap.jsx settlement / HexMap.jsx hex) through the SAME
    // startLoop/stopLoop manager and the SAME gate chain as every other bed.
    // SURFACE_BED_KEYS in services/ui/surfaceAmbience.js owns the
    // surface→bed table and the FLOOR mixing law with the weather beds
    // (surface ambience is the floor; an active weather bed takes precedence
    // on its surface — no double-bed stacking). EXISTING CC0 bundled assets
    // only (public/audio/CREDITS.md provenance): indoor → dungeon-ambient
    // (loopable dungeon/cave bed — "low frequency wind effect and water
    // drips", the ruling's dungeon-drip leg); settlement → old-tower-inn
    // (CREDITS' "Tavern mood bed 1", the ruling's tavern-murmur leg); hex →
    // birds-wind (the overland wind bed — the ruling's "overland wind at hex
    // elevation"; longest bundled bed at ~9.8 min, so it least often
    // loop-seams in a session). Evaluated spares left idle: fishing-village
    // (town-mood alt) and forest-ambience (forest-specific alt).
    'surface-dungeon': '/audio/dungeon-ambient.mp3',
    'surface-tavern': '/audio/old-tower-inn.mp3',
    'surface-overland': '/audio/birds-wind.mp3',
    // Scene-aware indoor beds (owner feedback 2027-01-01, cycle 18): the
    // indoor surface is not always a dungeon — an indoor board whose
    // sceneKind is 'shipDeck' or 'underwater' (stamped by the encounter
    // generators, the ONE canonical detection signal) gets its own bed
    // instead of the cave/dungeon floor. INDOOR_SCENE_BED_KEYS in
    // services/ui/surfaceAmbience.js owns that table; both keys keep the
    // surface-* prefix so isBedKey needs NO predicate change. New CC0
    // bundled assets (public/audio/CREDITS.md provenance): sea →
    // ocean-rumble (gmason, "ocean on a wild windy day with a low pass
    // filter", 84.6 s); underwater → underwater-ambient (cynicmusic
    // "Aquaria", "perfect looping underwater ambience … sample accurate
    // loop point", 44.0 s).
    'surface-sea': '/audio/ocean-rumble.mp3',
    'surface-underwater': '/audio/underwater-ambient.mp3',
    // Dice-tray cues (3D dice stage, ported from dnd-tools — Kenney "Casino
    // Audio" pack, CC0): the throw when the die leaves the tray, three clack
    // variants so the tumble never sounds machine-gunned, the landing thud and
    // the settle click. Fired through the diceCues adapter by the scene's
    // animation timeline; every gate above (sfx-enabled, volume, Sound Owner,
    // unlock) applies unchanged. MP3s, not WAVs — Safari has no Ogg Vorbis.
    'dice-throw': '/audio/dice/throw.mp3',
    'dice-clack-1': '/audio/dice/clack-1.mp3',
    'dice-clack-2': '/audio/dice/clack-2.mp3',
    'dice-clack-3': '/audio/dice/clack-3.mp3',
    'dice-thud': '/audio/dice/thud.mp3',
    'dice-settle': '/audio/dice/settle.mp3',
};

// localStorage pref slots (per-client UI settings, theme-toggle idiom).
// Default ON: nothing can sound before the user's own first pointerdown
// anyway (unlock model above), and cues are short and quiet by design.
// TWO volume channels (owner feedback 2027-01-01): sfx-volume = the one-shot
// cue lane, bed-volume = the looping ambience beds — the bed mixes against
// music/narration on its own slider. Both default to DEFAULT_SFX_VOLUME
// (one authored default; the split is a MIXING capability, not a new default
// sound level), and sfx-enabled still gates both.
const ENABLED_KEY = 'sfx-enabled';
const VOLUME_KEY = 'sfx-volume';
const BED_VOLUME_KEY = 'bed-volume';
export const DEFAULT_SFX_VOLUME = 0.6;

// The ONE source of truth for "is this cue key a bed": the looping ambience
// beds are the `surface-*` (Map/SettlementMap/HexMap hosts) and `weather-*`
// (WeatherAmbience) namespaces in CUE_URLS above. Everything else is a
// one-shot. Every channel decision (obtain-time stamping + both setters'
// live re-application) routes through this predicate — no scattered key
// string checks anywhere else.
export function isBedKey(key) {
    return key.startsWith('surface-') || key.startsWith('weather-');
}

export function isSfxEnabled() {
    try { return localStorage.getItem(ENABLED_KEY) !== '0'; } catch { return true; }
}

/** Persist the per-client SFX gate AND apply it IMMEDIATELY to the live
 *  ambience lane — the toggle's immediacy now matches the two volume setters
 *  (QA backlog 2027-01-01, the asymmetry fix). OFF silences EVERY pooled bed
 *  in place (the same stop shape stopLoop uses, minus the wanted-bed record —
 *  the record SURVIVES OFF so the ON flip can resume it; the host lifecycle's
 *  later stopLoop still clears it, so a bed never resurrects after the board
 *  is left). ON resumes the CURRENT wanted bed through startLoop — the FULL
 *  gate chain re-runs at resume time (Sound Owner, unlock, pending-want), so
 *  no surface remount is needed and no law is bypassed. One-shots are never
 *  touched here: OFF's future-start gate (gate()/startLoop entry) already
 *  covers them, and ON's hit-cue preview is the component's own playCue. */
export function setSfxEnabled(on) {
    try { localStorage.setItem(ENABLED_KEY, on ? '1' : '0'); } catch { /* ignore */ }
    if (on) {
        if (currentBedKey) startLoop(currentBedKey);
        return;
    }
    for (const [key, el] of pool.entries()) {
        if (isBedKey(key)) silence(el);
    }
}

/** Resume the CURRENT wanted bed after the master mute lifts (owner ask
 *  2027-01-02) — the setSfxEnabled ON-resume law verbatim: the wanted-bed
 *  record survived the mute (stamped before the gates), so unmute re-enters
 *  startLoop and the FULL gate chain re-runs (Sound Owner, unlock, sfx
 *  enabled). No wanted bed → honest no-op. */
export function resumeWantedBed() {
    if (currentBedKey) startLoop(currentBedKey);
}

export function getSfxVolume() {
    try {
        const raw = localStorage.getItem(VOLUME_KEY);
        if (raw === null) return DEFAULT_SFX_VOLUME; // Number(null) is 0 — absent means default
        const parsed = Number(raw);
        return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : DEFAULT_SFX_VOLUME;
    } catch { return DEFAULT_SFX_VOLUME; }
}

/** Persist the per-client ONE-SHOT volume AND re-apply it to every live
 *  one-shot element (beds are bed-volume's lane — never touched here). */
export function setSfxVolume(volume) {
    const clamped = Math.min(1, Math.max(0, Number(volume) || 0));
    try { localStorage.setItem(VOLUME_KEY, String(clamped)); } catch { /* ignore */ }
    for (const [key, el] of pool.entries()) {
        if (!isBedKey(key)) el.volume = clamped;
    }
}

export function getBedVolume() {
    try {
        const raw = localStorage.getItem(BED_VOLUME_KEY);
        if (raw === null) return DEFAULT_SFX_VOLUME; // Number(null) is 0 — absent means default
        const parsed = Number(raw);
        return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : DEFAULT_SFX_VOLUME;
    } catch { return DEFAULT_SFX_VOLUME; }
}

/** Persist the per-client AMBIENCE-BED volume AND re-apply it to every live
 *  bed element, so a running bed (surface or weather) responds immediately,
 *  not on its next start — the mirror of setSfxVolume's live law, split per
 *  channel by isBedKey. */
export function setBedVolume(volume) {
    const clamped = Math.min(1, Math.max(0, Number(volume) || 0));
    try { localStorage.setItem(BED_VOLUME_KEY, String(clamped)); } catch { /* ignore */ }
    for (const [key, el] of pool.entries()) {
        if (isBedKey(key)) el.volume = clamped;
    }
}

// ── One-time gesture unlock ──
let unlocked = false;
let unlockListener = null;
let pendingLoop = null; // loop key wanted while still locked (see header)
// The ambience lane's CURRENT wanted bed (the toggle-ON resume slot — see the
// header's toggle-immediacy law): the key `startLoop` last recorded for a bed,
// cleared when that key's `stopLoop` runs (the host lifecycle owns it). One
// slot, not a list — exactly ONE bed plays at a time (the SurfaceAmbience
// FLOOR mixing law), so the newest wanted bed IS the wanted bed.
let currentBedKey = null;

function unlockOnFirstGesture() {
    if (unlockListener || typeof document === 'undefined') return;
    unlockListener = () => {
        unlocked = true;
        consumePendingLoop();
    };
    document.addEventListener('pointerdown', unlockListener, { once: true });
}

function consumePendingLoop() {
    if (pendingLoop !== null && isSfxEnabled()) {
        const key = pendingLoop;
        pendingLoop = null;
        startLoop(key);
    }
}

// The browser's own activation truth: this session has ALREADY seen user
// interaction (SPA module-load lags the clicks that revealed the view — the
// eager listener would arm too late to ever see one). Where the API exists,
// it settles `unlocked` at every attempt without waiting for a next gesture.
function refreshUnlock() {
    if (unlocked) return;
    try {
        if (navigator.userActivation && navigator.userActivation.hasBeenActive) {
            unlocked = true;
            consumePendingLoop();
        }
    } catch { /* older engines: listener path remains the only route */ }
}

// Eager arm: unlocks on the user's first gesture of the session — long
// before any cue seam could otherwise fire.
unlockOnFirstGesture();

/** Test seam (resetSSEClient precedent): drop the pooled elements, the
 *  unlock listener, its flag and the cued-row id set so suites start from a
 *  cold audio module. */
export function resetAudioCues() {
    for (const el of pool.values()) el.pause();
    pool.clear();
    cuedRowIds.clear();
    if (unlockListener) document.removeEventListener('pointerdown', unlockListener);
    unlockListener = null;
    unlocked = false;
    pendingLoop = null;
    currentBedKey = null;
    unlockOnFirstGesture(); // cold module state = eagerly armed, mirror load
}

// ── Element pool (one instance per cue key) ──
const pool = new Map();

function obtain(key) {
    if (!pool.has(key)) {
        const el = new Audio(CUE_URLS[key]);
        // The element is born on ITS channel's volume (bed vs one-shot —
        // isBedKey is the single predicate), so a first-start element never
        // plays at the wrong channel's level.
        el.volume = isBedKey(key) ? getBedVolume() : getSfxVolume();
        pool.set(key, el);
    }
    return pool.get(key);
}

// Playback gate shared by every entry point: unknown key is a programming
// error (loud), locked/disabled/audio-less is a silent honest no-op. The
// Sound Owner law (Phase 5, soundOwner.js) joins it: the table has ONE set of
// speakers — a non-owner tab returns silently even with its own SFX toggle
// on (the toggle now governs the owner screen loudness, not per-seat play).
function gate(key) {
    if (!CUE_URLS[key]) {
        console.error(`[audioCues] unknown cue "${key}"`);
        return false;
    }
    if (!isSfxEnabled()) return false;
    // Master mute (owner ask 2027-01-02): the per-device "no sound from this
    // machine" gate — one-shots are DISCARDED while muted, never queued.
    if (isMasterMuted()) return false;
    if (!isSoundOwnerHere()) return false;
    refreshUnlock();
    if (!unlocked) {
        unlockOnFirstGesture();
        return false;
    }
    if (typeof Audio === 'undefined') return false;
    return true;
}

function attemptPlay(el) {
    const result = el.play();
    // jsdom/unlocked-but-refused playback honesty: play() may reject — a cue
    // that cannot sound fails silently, it never throws into a render seam.
    if (result && typeof result.catch === 'function') result.catch(() => {});
}

/** Fire a one-shot cue. Re-firing the SAME cue while it plays restarts the
 *  single pooled element (natural same-frame dedupe, see header). */
export function playCue(key) {
    if (!gate(key)) return;
    const el = obtain(key);
    el.loop = false;
    el.pause();
    el.currentTime = 0;
    attemptPlay(el);
}

/** Start a looping bed (weather ambience). Already-playing loops are left
 *  untouched — starting is idempotent, there is no clock-based fade. While
 *  still gesture-locked the wanted key is remembered (CURRENT truth, not an
 *  event) and started at unlock; see the unlock model in the header. The bed
 *  is ALSO recorded as the lane's CURRENT wanted bed (`currentBedKey`) BEFORE
 *  the gates run — the toggle-ON resume slot (header: toggle immediacy) — so
 *  a wanted-bed change made while muted/locked/non-owner still resumes on the
 *  ON flip, which re-enters startLoop and re-runs every gate verbatim. */
export function startLoop(key) {
    if (!CUE_URLS[key]) {
        console.error(`[audioCues] unknown cue "${key}"`);
        return;
    }
    if (isBedKey(key)) currentBedKey = key;
    if (!isSfxEnabled() || isMasterMuted() || typeof Audio === 'undefined') return;
    if (!isSoundOwnerHere()) return;
    refreshUnlock();
    if (!unlocked) {
        pendingLoop = key;
        unlockOnFirstGesture();
        return;
    }
    pendingLoop = null;
    const el = obtain(key);
    el.loop = true;
    if (el.paused) attemptPlay(el);
}

/** The ONE instant-stop shape for a pooled element (loop off, position
 *  reset) — shared by stopLoop and the toggle-OFF pool walk, so both doors
 *  silence a bed identically. */
function silence(el) {
    el.pause();
    el.loop = false;
    el.currentTime = 0;
}

/** Stop a looping bed immediately (instant stop, simplest honest thing).
 *  Also drops a not-yet-unlocked pending want, so a bed the user already
 *  left can never start late — and clears the wanted-bed record when it is
 *  THIS key's, so the toggle-ON resume lane never resurrects a bed whose
 *  surface has been left. */
export function stopLoop(key) {
    if (pendingLoop === key) pendingLoop = null;
    if (currentBedKey === key) currentBedKey = null;
    const el = pool.get(key);
    if (!el) return;
    silence(el);
}

// roll-entry branch of the decoder: attack outcomes + raw save results.
function cueForRollEntry(entry) {
    if (entry.rollType === 'attack') {
        if (entry.isNatural1) return 'fumble';
        if (entry.isCrit) return 'crit';
        if (entry.hit === true) return 'hit';
        if (entry.hit === false) return 'miss';
        return null;
    }
    if (entry.rollType === 'save' && entry.name !== 'Concentration Save') {
        if (entry.saveResult === 'success') return 'save-success';
        if (entry.saveResult === 'failure') return 'save-failure';
    }
    return null;
}

// ── Per-row idempotence for the SSE log cue lane (improve 2026-11-21) ──
// A duplicate delivery of the same log row — an SSE resend after a brief
// drop, or a CombatCues remount replaying the newest append — must never
// re-voice a moment. Every row the lane cues is remembered by its server-
// stamped GUID `id` (log.js addEntry stamps one on EVERY append) and later
// deliveries of that id stay silent. The set lives at MODULE level, like the
// element pool above, so the guard survives component remounts; only a page
// reload empties it, and there the cue lane's no-initial-GET mount law means
// history never retro-cues anyway. Bounded FIFO: Sets iterate insertion order,
// so the oldest cued id evicts first; the cap comfortably outlives the shared
// lane's traffic (the server log caps at 500 rows).
const MAX_CUED_ROW_IDS = 200;
const cuedRowIds = new Set();

/** Record that log row `id` has been through the cue lane. Returns TRUE when
 *  the id was already recorded — the caller must then stay silent. */
export function alreadyCued(id) {
    if (cuedRowIds.has(id)) return true;
    cuedRowIds.add(id);
    if (cuedRowIds.size > MAX_CUED_ROW_IDS) {
        cuedRowIds.delete(cuedRowIds.values().next().value);
    }
    return false;
}

/**
 * Decode one already-synced log entry into a cue key, or null for "stay
 * silent". Pure twin of the outcome badges the log/TV panel already render
 * (RollAttackBadges/RollModeBadges read the same flags):
 *
 * - attack rolls: natural-1 fumbles outrank everything, then crits, then
 *   plain hit/miss. Damage/initiative rolls produce nothing — damage's HP
 *   movement gets its audio twin at the floater seam instead (HpFeedback),
 *   so no moment is ever double-voiced.
 * - saving-throw rolls (saveResult 'success'/'failure'): the one moment no
 *   other lane voices (failed-save damage is silent here, successful saves
 *   have no floater). Concentration saves are EXCLUDED — they re-voice every
 *   hit taken and would machine-gun the table. Special outcomes (e.g.
 *   'soulstitch_auto_success') are not raw save results: they stay silent.
 * - hp_change stamped threshold 'dead': a monster falls silent forever
 *   ('monster-death'); a player at 0 HP is DYING, not dead (5e), so the
 *   softer 'player-down' sounds — the entry's isPlayer stamp written by the
 *   damage/GM-override lanes is what tells them apart.
 * - death_save result 'dead' (the fatal third failure): the true player
 *   death — the serious 'player-death' knell. Rolls/stabilize/clear stay
 *   silent; the table already hears the dice.
 */
// G1–G9 (owner pick 2027-01-02): the encounter/cast/rest/condition moments
// the log lane already records get their audio twin here — every branch
// rides the SAME row class the log/TV panels already render. Hoisted out of
// cueForLogEntry for the complexity cap (cueForRollEntry precedent).
function cueForCampaignMoment(entry) {
    if (entry.type === 'encounter') {
        // G1: the board fills (initiative rolled / encounter started).
        if (entry.action === 'started') return 'combat-start';
        // G6: a creature joins (EB join, quick-spawn, map-door start,
        // summons) — a whole war-band joining in one batch collapses to ONE
        // audible hit through the pool's same-key guard.
        if (entry.action === 'joined') return 'summon';
        return null;
    }
    // G3: any cast lane stamps a spell row (the narration words lane reads
    // the same rows).
    if (entry.type === 'spell') return 'spell-cast';
    // G4: concentrationService's generic break-name emitter (SP-011 byte
    // shape) — the one row that names the spell whose focus actually broke.
    if (entry.type === 'ability_use' && typeof entry.description === 'string'
        && entry.description.startsWith('Concentration broken')) return 'concentration-break';
    if (entry.type === 'condition') {
        // G7: condition events (applied/removed/broken/manual). The
        // concentration lane's own removals ride the dc "Concentration lost
        // by …" and ALREADY voice the break through the ability_use emitter
        // above — skipped here so one moment is never double-voiced.
        if (typeof entry.dc === 'string' && entry.dc.startsWith('Concentration lost')) return null;
        return 'condition';
    }
    // G8: short OR long rest completion rows.
    if (entry.type === 'short_rest' || entry.type === 'long_rest') return 'rest';
    return null;
}

export function cueForLogEntry(entry) {
    if (!entry) return null;
    if (entry.type === 'roll') return cueForRollEntry(entry);
    if (entry.type === 'hp_change' && entry.threshold === 'dead') {
        return entry.isPlayer ? 'player-down' : 'monster-death';
    }
    if (entry.type === 'death_save' && entry.result === 'dead') return 'player-death';
    return cueForCampaignMoment(entry);
}
