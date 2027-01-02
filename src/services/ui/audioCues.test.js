// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-13
// Roadmap Item 10 (sensory cues) — the audio playback lane contract.
// Lanes: the asset census (the exact cue map, every referenced file exists on
// disk with an honest length/format), the pure log-entry → cue decoder truth
// table, the playback gate (gesture-unlock: locked → SILENT no-throw with
// nothing queued; the navigator.userActivation lazy-load path; unknown key
// loud but never throwing; rejected play() swallowed; Sound Owner non-owner
// silence), the per-client localStorage prefs (enabled default ON; the TWO
// volume channels — sfx-volume one-shots vs bed-volume looping beds, the
// isBedKey predicate as the single source of truth — each clamped +
// live-applied to its own elements), the SFX-TOGGLE IMMEDIACY lane (QA
// backlog 2027-01-01: OFF silences every live pooled bed at the flip; ON
// resumes the current wanted bed through the full gate chain — no remount,
// no law bypassed), the single-element pool (same-cue restart = the
// only machine-gun dedupe; distinct cues layer), the weather loop
// lifecycle incl. the pending-want laws while locked, and the surface-bed
// lifecycle (owner ruling 2027-01-01: the same loop/gate/pending-want laws
// ride the three surface keys — the surface→bed mapping itself is pinned in
// components/common/SurfaceAmbience.test.jsx).
// The Audio element mock is the global one from src/test/setup.js
// (Audio.instances census); resetAudioCues gives every test a cold module.
// Covered ELSEWHERE, deliberately not restated: alreadyCued row idempotence
// + decoder wiring (CombatCues.test.jsx, App.combat-cues.test.jsx), weather
// condition → bed mapping (WeatherAmbience.test.jsx), the prefs widget UI
// (SoundSfxControls.test.jsx), the isSoundOwnerHere predicate itself
// (soundOwner.test.js).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
    CUE_URLS, DEFAULT_SFX_VOLUME,
    isSfxEnabled, setSfxEnabled,
    getSfxVolume, setSfxVolume,
    getBedVolume, setBedVolume, isBedKey,
    playCue, startLoop, stopLoop, resumeWantedBed,
    cueForLogEntry,
    resetAudioCues,
} from './audioCues.js';
import { setMasterMuted } from './soundMaster.js';

const MockAudio = globalThis.Audio;

// Simulate the user's own first interaction (the browser-unlock gesture).
// The one-time pointerdown listener is armed EAGERLY (module load), so a
// bare gesture suffices; the silent pre-gesture playCue keeps the helper
// honest to its old shape and the census clear gives a clean per-test count.
const unlock = () => {
    playCue('hit');
    document.dispatchEvent(new Event('pointerdown'));
    MockAudio.instances.length = 0;
};

const elements = () => MockAudio.instances;

const attack = (overrides = {}) => ({
    type: 'roll', rollType: 'attack', characterName: 'Alice', name: 'Longsword',
    hit: true, ...overrides,
});

beforeEach(() => {
    resetAudioCues();
    MockAudio.instances.length = 0;
    localStorage.clear();
});

afterEach(() => {
    resetAudioCues();
    vi.restoreAllMocks();
});

describe('asset census & cue map', () => {
    it('the cue map IS this exact contract, and every URL resolves to a real file in public/audio/', () => {
        expect(CUE_URLS).toEqual({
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
            'combat-start': '/audio/combat-start.wav',
            'damage-taken': '/audio/damage-taken.wav',
            'spell-cast': '/audio/spell-cast.wav',
            'concentration-break': '/audio/concentration-break.wav',
            'victory': '/audio/victory.wav',
            'summon': '/audio/summon.wav',
            'condition': '/audio/condition.wav',
            'rest': '/audio/rest.wav',
            'quest-complete': '/audio/quest-complete.wav',
            'weather-birds': '/audio/weather-birds.wav',
            'weather-soft': '/audio/weather-soft.wav',
            'weather-rain': '/audio/weather-rain.wav',
            'weather-storm': '/audio/weather-storm.wav',
            'weather-snow': '/audio/weather-snow.wav',
            'weather-wind': '/audio/weather-wind.wav',
            'weather-extreme': '/audio/weather-extreme.wav',
            'surface-dungeon': '/audio/dungeon-ambient.mp3',
            'surface-tavern': '/audio/old-tower-inn.mp3',
            'surface-overland': '/audio/birds-wind.mp3',
            'surface-sea': '/audio/ocean-rumble.mp3',
            'surface-underwater': '/audio/underwater-ambient.mp3',
            'dice-throw': '/audio/dice/throw.mp3',
            'dice-clack-1': '/audio/dice/clack-1.mp3',
            'dice-clack-2': '/audio/dice/clack-2.mp3',
            'dice-clack-3': '/audio/dice/clack-3.mp3',
            'dice-thud': '/audio/dice/thud.mp3',
            'dice-settle': '/audio/dice/settle.mp3',
        });
        for (const [key, url] of Object.entries(CUE_URLS)) {
            const file = join(process.cwd(), 'public', url.slice(1));
            expect(existsSync(file), `${key} → ${url} must exist on disk`).toBe(true);
        }
    });

    it('one-shots are ≤1 s (ceremonial cues ≤1.5 s) and the weather beds are 4–7 s loops (16-bit mono PCM header)', () => {
        const ceremonial = new Set(['levelup', 'player-death', 'victory']);
        for (const [key, url] of Object.entries(CUE_URLS)) {
            const buf = readFileSync(join(process.cwd(), 'public', url.slice(1)));
            if (url.endsWith('.mp3')) {
                // Dice cues ship as MP3 (Kenney CC0 pack — Safari-safe): no
                // PCM header to parse, so lock presence + a real MP3/ID3 start.
                expect(buf.length, `${key} non-empty`).toBeGreaterThan(0);
                const isId3 = buf.subarray(0, 3).toString() === 'ID3';
                const isFrameSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
                expect(isId3 || isFrameSync, `${key} MP3 header`).toBe(true);
                continue;
            }
            expect(buf.subarray(0, 4).toString()).toBe('RIFF');
            expect(buf.readUInt16LE(22), `${key} is mono`).toBe(1);
            const rate = buf.readUInt32LE(24);
            const seconds = buf.readUInt32LE(40) / (rate * 2);
            if (key.startsWith('weather')) {
                expect(seconds, `${key} loop length`).toBeGreaterThanOrEqual(4);
                expect(seconds).toBeLessThanOrEqual(7);
            } else if (ceremonial.has(key)) {
                expect(seconds, `${key} ceremonial length`).toBeLessThanOrEqual(1.5);
            } else {
                expect(seconds, `${key} length`).toBeLessThanOrEqual(1);
            }
        }
    });
});

describe('cueForLogEntry decoder', () => {
    it('attack entries resolve fumble > crit > hit > miss', () => {
        expect(cueForLogEntry(attack({ isNatural1: true, hit: false }))).toBe('fumble');
        expect(cueForLogEntry(attack({ isCrit: true, isNatural20: true }))).toBe('crit');
        expect(cueForLogEntry(attack())).toBe('hit');
        expect(cueForLogEntry(attack({ hit: false }))).toBe('miss');
    });

    it('raw save results cue success/failure; special outcomes stay silent', () => {
        expect(cueForLogEntry({ type: 'roll', rollType: 'save', saveResult: 'success' })).toBe('save-success');
        expect(cueForLogEntry({ type: 'roll', rollType: 'save', saveResult: 'failure' })).toBe('save-failure');
        // Special (non-raw) outcomes are not the table's save moment — silent.
        expect(cueForLogEntry({ type: 'roll', rollType: 'save', saveResult: 'soulstitch_auto_success' })).toBeNull();
        expect(cueForLogEntry({ type: 'roll', rollType: 'save', saveResult: { success: true } })).toBeNull();
        expect(cueForLogEntry({ type: 'roll', rollType: 'save' })).toBeNull();
        // Concentration saves re-voice every hit taken — never a second cue.
        expect(cueForLogEntry({ type: 'roll', rollType: 'save', name: 'Concentration Save', saveResult: 'success' })).toBeNull();
        // End-of-turn condition repeats (rollType 'condition-save', boolean
        // success) fire every round per effect — machine-gun, stay silent.
        expect(cueForLogEntry({ type: 'roll', rollType: 'condition-save', success: true })).toBeNull();
    });

    it('dead-threshold HP changes cue monster-death vs player-down', () => {
        expect(cueForLogEntry({ type: 'hp_change', threshold: 'dead', targetName: 'Goblin' })).toBe('monster-death');
        expect(cueForLogEntry({ type: 'hp_change', threshold: 'dead', targetName: 'Thorin', isPlayer: true })).toBe('player-down');
        // No dead threshold (plain damage, bloodied, heals) stays silent —
        // the floater/heal lane already voices HP movement.
        expect(cueForLogEntry({ type: 'hp_change', threshold: 'bloodied' })).toBeNull();
        expect(cueForLogEntry({ type: 'hp_change', delta: -5 })).toBeNull();
        expect(cueForLogEntry({ type: 'hp_change', delta: 5, isHealing: true })).toBeNull();
    });

    it('the fatal third death save cues player-death; other tracks silent', () => {
        expect(cueForLogEntry({ type: 'death_save', characterName: 'Thorin', result: 'dead' })).toBe('player-death');
        expect(cueForLogEntry({ type: 'death_save', characterName: 'Thorin', result: 'stable' })).toBeNull();
        expect(cueForLogEntry({ type: 'death_save', characterName: 'Thorin', result: 'removed' })).toBeNull();
        // Plain death-save rolls (success boolean, no terminal result) silent.
        expect(cueForLogEntry({ type: 'death_save', success: false, totalFailures: 2 })).toBeNull();
    });

    it('G1–G9 (owner pick 2027-01-02): the encounter/cast/break/condition/rest moments voice their cues', () => {
        // G1 — the board fills.
        expect(cueForLogEntry({ type: 'encounter', action: 'started', encounterName: 'Orc Ambush' })).toBe('combat-start');
        // G6 — a creature joins (EB join / quick-spawn / map-door / summons).
        expect(cueForLogEntry({ type: 'encounter', action: 'joined', creatureName: 'Goblin' })).toBe('summon');
        // Other encounter legs (completed/loot) stay silent — not a cue moment.
        expect(cueForLogEntry({ type: 'encounter', action: 'completed' })).toBeNull();
        expect(cueForLogEntry({ type: 'encounter', action: 'loot_awarded' })).toBeNull();
        // G3 — any cast lane's spell row.
        expect(cueForLogEntry({ type: 'spell', characterName: 'Gandalf', spellName: 'Fire Bolt' })).toBe('spell-cast');
        // G4 — concentrationService's generic break-name emitter (SP-011 shape).
        expect(cueForLogEntry({
            type: 'ability_use', characterName: 'Elvenar', abilityName: 'Haste',
            description: 'Concentration broken; Haste ends.',
        })).toBe('concentration-break');
        // An unrelated ability_use stays silent.
        expect(cueForLogEntry({ type: 'ability_use', abilityName: 'Sneak Attack', description: 'adds 3d6' })).toBeNull();
        // G7 — condition events voice; the concentration lane's own removals
        // are skipped so the break is never double-voiced.
        expect(cueForLogEntry({ type: 'condition', action: 'applied', condition: 'Frightened' })).toBe('condition');
        expect(cueForLogEntry({ type: 'condition', action: 'removed', condition: 'Prone' })).toBe('condition');
        expect(cueForLogEntry({ type: 'condition', action: 'removed', condition: 'Incapacitated', dc: 'Concentration lost by Elvenar' })).toBeNull();
        // G8 — short OR long rest completion rows.
        expect(cueForLogEntry({ type: 'short_rest', message: 'Hit Dice spent' })).toBe('rest');
        expect(cueForLogEntry({ type: 'long_rest', message: 'Full rest' })).toBe('rest');
    });

    it('anything that is not a voiced moment stays silent (no double-voice)', () => {
        expect(cueForLogEntry(attack({ hit: undefined }))).toBeNull();
        expect(cueForLogEntry({ type: 'roll', rollType: 'damage', hit: true, isCrit: true })).toBeNull();
        expect(cueForLogEntry({ type: 'roll', rollType: 'initiative' })).toBeNull();
        expect(cueForLogEntry({ type: 'note' })).toBeNull();
        expect(cueForLogEntry(null)).toBeNull();
    });
});

describe('playback gate', () => {
    it('before any user gesture the cue fails SILENTLY — no element, no throw, nothing queued', () => {
        expect(() => playCue('hit')).not.toThrow();
        expect(elements()).toHaveLength(0);

        // The gesture lands…
        unlock();
        // …and NOTHING stored-up blasts on unlock: the pre-gesture attempt is
        // gone (one-shots wanted while locked are discarded, never queued),
        // only a fresh attempt after the gesture plays.
        expect(elements()).toHaveLength(0);
        playCue('hit');
        expect(elements()).toHaveLength(1);
        expect(elements()[0].play).toHaveBeenCalledTimes(1);
    });

    it('unknown cue key is a loud programming error but never throws', () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        unlock();
        expect(() => playCue('nope')).not.toThrow();
        expect(error).toHaveBeenCalledWith('[audioCues] unknown cue "nope"');
        expect(elements()).toHaveLength(0);
    });

    it('master mute (owner ask 2027-01-02) silences one-shots AND beds; unmute resumes the wanted bed', () => {
        unlock();
        setMasterMuted(true);
        playCue('hit');
        startLoop('surface-dungeon');
        // The gate refuses BOTH lanes: zero pooled elements while muted.
        expect(elements()).toHaveLength(0);
        setMasterMuted(false);
        // The wanted-bed record survived the mute (stamped before the gates),
        // so the resume lane re-enters startLoop and the bed plays.
        resumeWantedBed();
        playCue('hit');
        expect(elements().length).toBe(2);
        expect(elements()[0].play).toHaveBeenCalledTimes(1);
    });

    it('a rejected play() (browser refusal) is swallowed, never thrown', async () => {
        unlock();
        playCue('hit');
        const el = elements()[0];
        el.play.mockImplementationOnce(() => Promise.reject(new DOMException('blocked')));
        expect(() => playCue('hit')).not.toThrow();
        await Promise.resolve(); // let the rejection settle — the .catch must absorb it
        expect(el.play).toHaveBeenCalledTimes(2);
    });

    it('navigator.userActivation settles the gate without a listener-visible gesture (SPA lazy-load lag)', () => {
        // The module can EVALUATE after the session's clicks (view-split
        // lazy load). The browser's own activation truth must then unlock
        // immediately — no queued one-shots, but the current bed plays.
        Object.defineProperty(navigator, 'userActivation', {
            value: { hasBeenActive: true }, configurable: true,
        });
        try {
            playCue('hit');
            expect(elements()[0].src).toContain('/audio/hit.wav');
            startLoop('weather-wind');
            expect(elements()[1].src).toContain('/audio/weather-wind.wav');
            expect(elements()[1].loop).toBe(true);
        } finally {
            delete navigator.userActivation;
        }
    });

    it('a non-owner tab stays silent — one set of speakers at the table (Sound Owner law)', () => {
        // GM laptop with the TV pref on: the claim says sound lives on the TV
        // screen, so this tab is not the speaker even with SFX enabled and a
        // gesture landed. A locked startLoop stores NO pending want either.
        localStorage.setItem('initiative-tv', '1');
        startLoop('weather-wind');
        document.dispatchEvent(new Event('pointerdown'));
        expect(elements()).toHaveLength(0);
        playCue('hit'); // unlocked now — still not the speaker
        expect(elements()).toHaveLength(0);
    });
});

describe('per-client prefs (localStorage UI lanes)', () => {
    it('prefs default honestly and persist clamped: enabled ON, volume 0–1', () => {
        expect(isSfxEnabled()).toBe(true); // default ON
        setSfxEnabled(false);
        expect(localStorage.getItem('sfx-enabled')).toBe('0');
        expect(isSfxEnabled()).toBe(false);
        setSfxEnabled(true);
        expect(localStorage.getItem('sfx-enabled')).toBe('1');

        expect(getSfxVolume()).toBe(DEFAULT_SFX_VOLUME); // absent means the authored default
        setSfxVolume(0.35);
        expect(localStorage.getItem('sfx-volume')).toBe('0.35');
        expect(getSfxVolume()).toBe(0.35);
        setSfxVolume(5);
        expect(getSfxVolume()).toBe(1); // clamped high
        setSfxVolume(-2);
        expect(getSfxVolume()).toBe(0); // clamped low
    });

    it('OFF mutes even after the unlock gesture', () => {
        unlock();
        setSfxEnabled(false);
        playCue('crit');
        expect(elements()).toHaveLength(0);
    });
});

// The TWO volume channels (owner feedback 2027-01-01 — the mixing ask):
// sfx-volume governs the one-shot cue lane, bed-volume the looping ambience
// beds (surface-* + weather-*), so the bed mixes against music/narration on
// its own slider. isBedKey is the ONE predicate; both setters re-apply to
// their own LIVE pooled elements immediately (the pre-split live-law, split
// per channel), and obtain() stamps a new element on its own channel.
describe('bed-volume channel (the loop/one-shot split)', () => {
    it('isBedKey is the single source of truth: surface-* + weather-* are beds, everything else is a one-shot', () => {
        for (const key of ['surface-dungeon', 'surface-tavern', 'surface-overland',
            'surface-sea', 'surface-underwater',
            'weather-birds', 'weather-soft', 'weather-rain', 'weather-storm', 'weather-snow', 'weather-wind', 'weather-extreme']) {
            expect(isBedKey(key), key).toBe(true);
        }
        for (const key of ['hit', 'crit', 'miss', 'fumble', 'heal', 'levelup', 'save-success', 'save-failure',
            'monster-death', 'player-down', 'player-death',
            'dice-throw', 'dice-clack-1', 'dice-clack-2', 'dice-clack-3', 'dice-thud', 'dice-settle']) {
            expect(isBedKey(key), key).toBe(false);
        }
    });

    it('bed-volume defaults honestly and persists clamped: 0–1, absent = the authored default', () => {
        expect(getBedVolume()).toBe(DEFAULT_SFX_VOLUME); // absent means the default
        setBedVolume(0.25);
        expect(localStorage.getItem('bed-volume')).toBe('0.25');
        expect(getBedVolume()).toBe(0.25);
        setBedVolume(5);
        expect(getBedVolume()).toBe(1); // clamped high
        setBedVolume(-2);
        expect(getBedVolume()).toBe(0); // clamped low
    });

    it('a live bed hears a bed-volume change immediately — and NEVER the sfx slider', () => {
        unlock();
        startLoop('weather-wind');
        const bed = elements()[0];
        expect(bed.volume).toBe(DEFAULT_SFX_VOLUME);
        setBedVolume(0.2);
        expect(bed.volume).toBe(0.2); // immediate re-apply to the live loop
        setSfxVolume(0.9);
        expect(bed.volume).toBe(0.2); // the sfx lane never touches a bed
    });

    it('a live one-shot hears a sfx-volume change immediately — and NEVER the bed slider', () => {
        unlock();
        setBedVolume(0.15);
        playCue('hit');
        const oneShot = elements()[0];
        expect(oneShot.volume).toBe(DEFAULT_SFX_VOLUME); // born on the sfx default, not the bed's
        setSfxVolume(0.7);
        expect(oneShot.volume).toBe(0.7); // immediate re-apply
        setBedVolume(0.05);
        expect(oneShot.volume).toBe(0.7); // the bed lane never touches a one-shot
    });

    it('the channels mix: a bed and a one-shot carry independent volumes at once', () => {
        unlock();
        setSfxVolume(0.8);
        setBedVolume(0.3);
        startLoop('surface-dungeon');
        playCue('crit');
        const bed = elements().find(el => el.loop);
        const oneShot = elements().find(el => !el.loop);
        expect(bed.volume).toBe(0.3);
        expect(oneShot.volume).toBe(0.8);
    });

    it('obtain() stamps a NEW element on its own channel (bed volume, not sfx)', () => {
        unlock();
        setSfxVolume(0.9);
        setBedVolume(0.1);
        startLoop('surface-tavern'); // the bed element is born HERE
        const bed = elements()[0];
        expect(bed.volume).toBe(0.1); // bed-volume at creation, not sfx-volume
        playCue('heal'); // a one-shot born after the split
        const oneShot = elements()[1];
        expect(oneShot.volume).toBe(0.9);
    });
});

describe('playback pool', () => {
    it('one pooled element per cue key: a repeated cue RESTARTS it, a distinct cue gets its own', () => {
        unlock();
        playCue('hit');
        playCue('hit');
        playCue('hit');
        expect(elements()).toHaveLength(1); // the same-batch machine-gun dedupe
        const hit = elements()[0];
        expect(hit.src).toContain('/audio/hit.wav');
        expect(hit.play).toHaveBeenCalledTimes(3);
        expect(hit.pause).toHaveBeenCalledTimes(3); // each fire restarts the single element

        playCue('crit'); // distinct cues keep distinct elements (audibly layerable)
        expect(elements()).toHaveLength(2);
        expect(elements()[1].src).toContain('/audio/crit.wav');
        expect(elements()[1].play).toHaveBeenCalledTimes(1);
    });
});

describe('weather loop lifecycle', () => {
    it('starts once, is idempotent while running, stops instantly, re-arms', () => {
        unlock();
        startLoop('weather-wind');
        startLoop('weather-wind');
        const el = elements()[0];
        expect(el.loop).toBe(true);
        expect(el.play).toHaveBeenCalledTimes(1);

        el.currentTime = 3.5; // a real position, so the stop-reset is an honest assertion
        stopLoop('weather-wind');
        expect(el.pause).toHaveBeenCalledTimes(1);
        expect(el.loop).toBe(false);
        expect(el.currentTime).toBe(0);

        // Re-arm after clear → plays again on the same pooled element.
        startLoop('weather-wind');
        expect(elements()).toHaveLength(1);
        expect(el.play).toHaveBeenCalledTimes(2);

        // stopLoop for a cue that never started is inert.
        expect(() => stopLoop('weather-rain')).not.toThrow();
        expect(elements()).toHaveLength(1);
    });

    it('locked: no element yet; the unlock gesture starts the wanted bed (current-truth law)', () => {
        startLoop('weather-wind');
        expect(elements()).toHaveLength(0); // silent while locked…
        document.dispatchEvent(new Event('pointerdown'));
        const el = elements()[0]; // …but the CURRENT bed starts at unlock, not a stale blast
        expect(el).toBeDefined();
        expect(el.src).toContain('/audio/weather-wind.wav');
        expect(el.loop).toBe(true);
        expect(el.play).toHaveBeenCalledTimes(1);
    });

    it('stopLoop while locked cancels the pending want — no late start on unlock', () => {
        startLoop('weather-wind');
        stopLoop('weather-wind');
        document.dispatchEvent(new Event('pointerdown'));
        expect(elements()).toHaveLength(0);
    });

    it('a newer wanted bed overwrites the pending one (weather changed while locked)', () => {
        startLoop('weather-rain');
        startLoop('weather-storm'); // the storm bed replaced the rain want before any gesture
        document.dispatchEvent(new Event('pointerdown'));
        const looped = elements().filter(el => el.loop);
        expect(looped).toHaveLength(1);
        expect(looped[0].src).toContain('/audio/weather-storm.wav');
    });

    it('muted: the loop never starts, not even on unlock', () => {
        setSfxEnabled(false);
        startLoop('weather-wind');
        document.dispatchEvent(new Event('pointerdown'));
        expect(elements()).toHaveLength(0);
    });
});

// Surface ambience beds (owner ruling 2027-01-01): the surface→bed mapping
// and the FLOOR mixing law are pinned in components/common/SurfaceAmbience.
// test.jsx — this block pins that the three surface keys ride the SAME
// manager laws as the weather beds: loop lifecycle, the unlock-pending-want
// law (locked = remember the CURRENT desired bed), the mute gate, and the
// Sound Owner gate. No new manager, no new gates.
describe('surface bed lifecycle (owner ruling 2027-01-01)', () => {
    it('a surface bed is a loop like any other: starts once, idempotent while running, stops instantly', () => {
        unlock();
        startLoop('surface-dungeon');
        startLoop('surface-dungeon');
        const el = elements()[0];
        expect(el.src).toContain('/audio/dungeon-ambient.mp3');
        expect(el.loop).toBe(true);
        expect(el.play).toHaveBeenCalledTimes(1);

        el.currentTime = 3.5; // a real position, so the stop-reset is an honest assertion
        stopLoop('surface-dungeon');
        expect(el.pause).toHaveBeenCalledTimes(1);
        expect(el.loop).toBe(false);
        expect(el.currentTime).toBe(0);

        // Leaving the surface and re-entering it restarts the same pooled bed.
        startLoop('surface-dungeon');
        expect(elements()).toHaveLength(1);
        expect(el.play).toHaveBeenCalledTimes(2);
    });

    it('the scene-aware indoor beds (sea + underwater) ride the same loop lifecycle', () => {
        unlock();
        startLoop('surface-sea');
        const sea = elements()[0];
        expect(sea.src).toContain('/audio/ocean-rumble.mp3');
        expect(sea.loop).toBe(true);
        expect(sea.play).toHaveBeenCalledTimes(1);

        startLoop('surface-underwater');
        const under = elements()[1];
        expect(under.src).toContain('/audio/underwater-ambient.mp3');
        expect(under.loop).toBe(true);

        stopLoop('surface-sea');
        expect(sea.pause).toHaveBeenCalledTimes(1);
        expect(sea.loop).toBe(false);
    });

    it('locked: the CURRENT surface bed is the remembered want and starts at unlock', () => {
        startLoop('surface-tavern');
        expect(elements()).toHaveLength(0); // silent while locked…
        document.dispatchEvent(new Event('pointerdown'));
        const el = elements()[0]; // …the inn bed starts at unlock, not a stale blast
        expect(el.src).toContain('/audio/old-tower-inn.mp3');
        expect(el.loop).toBe(true);
        expect(el.play).toHaveBeenCalledTimes(1);
    });

    it('locked then left: stopLoop cancels the pending surface want — no late start on unlock', () => {
        startLoop('surface-overland');
        stopLoop('surface-overland');
        document.dispatchEvent(new Event('pointerdown'));
        expect(elements()).toHaveLength(0);
    });

    it('muted: the surface bed never starts, not even on unlock', () => {
        setSfxEnabled(false);
        startLoop('surface-dungeon');
        document.dispatchEvent(new Event('pointerdown'));
        expect(elements()).toHaveLength(0);
    });

    it('a non-owner tab stays silent — the surface bed obeys the Sound Owner law too', () => {
        localStorage.setItem('initiative-tv', '1');
        startLoop('surface-dungeon');
        document.dispatchEvent(new Event('pointerdown'));
        expect(elements()).toHaveLength(0);
    });
});

// The SFX toggle's IMMEDIACY lane (QA backlog 2027-01-01 — the asymmetry fix):
// the toggle used to gate only FUTURE starts while both volume setters re-
// stamped live pooled elements, so an OFF flip mid-bed left the bed audibly
// playing and an ON flip never resumed it. setSfxEnabled now mirrors the
// volume setters' live law: OFF silences every pooled bed in place; ON resumes
// the CURRENT wanted bed (the startLoop-recorded key) through the FULL gate
// chain — no surface remount, no law bypassed. The wanted-bed record survives
// OFF (the host lifecycle's stopLoop still clears it) and records even while
// muted, so the ON flip resumes whatever the ambience lane wants NOW.
describe('SFX toggle immediacy (QA backlog 2027-01-01)', () => {
    it('OFF silences a live surface bed AT THE FLIP — the exact stop shape, no residual looping', () => {
        unlock();
        startLoop('surface-dungeon');
        const bed = elements()[0];
        expect(bed.paused).toBe(false);
        expect(bed.loop).toBe(true);

        setSfxEnabled(false);

        expect(bed.pause).toHaveBeenCalledTimes(1);
        expect(bed.paused).toBe(true);
        expect(bed.loop).toBe(false);
        expect(bed.currentTime).toBe(0);
        expect(bed.play).toHaveBeenCalledTimes(1); // no re-start, no late play
        expect(localStorage.getItem('sfx-enabled')).toBe('0');
    });

    it('OFF silences a live weather bed too — isBedKey routes BOTH bed namespaces through the one walk', () => {
        unlock();
        startLoop('weather-rain');
        const bed = elements()[0];
        setSfxEnabled(false);
        expect(bed.paused).toBe(true);
        expect(bed.loop).toBe(false);
    });

    it('ON resumes the wanted bed on the SAME pooled element — no remount, no new element', () => {
        unlock();
        startLoop('surface-dungeon');
        const bed = elements()[0];
        setSfxEnabled(false);
        expect(bed.paused).toBe(true);

        setSfxEnabled(true);

        expect(elements()).toHaveLength(1); // the pool reuses the bed element
        expect(bed.paused).toBe(false);
        expect(bed.loop).toBe(true);
        expect(bed.play).toHaveBeenCalledTimes(2); // the resume re-play
        expect(localStorage.getItem('sfx-enabled')).toBe('1');
    });

    it('ON with NO wanted bed is a no-op — nothing to resume, nothing created', () => {
        unlock();
        setSfxEnabled(false);
        setSfxEnabled(true);
        expect(elements()).toHaveLength(0); // no bed was ever wanted
    });

    it('a bed LEFT while OFF stays left — the host lifecycle\'s stopLoop clears the wanted record', () => {
        unlock();
        startLoop('surface-dungeon');
        const bed = elements()[0];
        stopLoop('surface-dungeon'); // the surface unmounts (board left)
        setSfxEnabled(false);
        setSfxEnabled(true);
        expect(elements()).toHaveLength(1);
        expect(bed.play).toHaveBeenCalledTimes(1); // the single start — NO resurrection
        expect(bed.paused).toBe(true);
    });

    it('a wanted-bed change made WHILE OFF is recorded — ON resumes the NEWEST want', () => {
        unlock();
        setSfxEnabled(false);
        startLoop('surface-overland'); // the hex floor, wanted while muted
        startLoop('weather-wind');     // the weather bed takes the floor — newest want
        expect(elements()).toHaveLength(0); // muted: still silent
        setSfxEnabled(true);
        const el = elements()[0];
        expect(el.src).toContain('/audio/weather-wind.wav'); // the newest want resumes
        expect(el.loop).toBe(true);
    });

    it('locked: an OFF/ON round trip keeps the pending want — the bed still starts AT unlock', () => {
        // Cold module = gesture-locked (beforeEach's resetAudioCues re-arms it).
        startLoop('weather-wind'); // locked → pending want + wanted-bed record, silent
        expect(elements()).toHaveLength(0);
        setSfxEnabled(false); // OFF — the pool is empty (nothing was ever created)
        setSfxEnabled(true);  // ON — re-arms the pending want through startLoop
        expect(elements()).toHaveLength(0); // still locked → still silent
        document.dispatchEvent(new Event('pointerdown'));
        const el = elements()[0];
        expect(el.src).toContain('/audio/weather-wind.wav');
        expect(el.play).toHaveBeenCalledTimes(1);
    });

    it('the ON resume re-runs the Sound Owner gate — a non-owner tab stays silent', () => {
        unlock();
        startLoop('surface-dungeon');
        const bed = elements()[0];
        setSfxEnabled(false);
        localStorage.setItem('initiative-tv', '1'); // sound now lives on the TV screen
        setSfxEnabled(true);
        expect(bed.play).toHaveBeenCalledTimes(1); // the resume attempt is gate-refused
        expect(bed.paused).toBe(true);
    });

    it('the OFF walk never touches one-shots — the cue lane\'s future-start gate is theirs', () => {
        unlock();
        playCue('hit');
        const oneShot = elements().find(el => el.src.includes('/audio/hit.wav'));
        startLoop('surface-dungeon');
        setSfxEnabled(false); // the walk silences the bed only
        expect(oneShot.volume).toBe(DEFAULT_SFX_VOLUME); // volume untouched…
        playCue('crit'); // …and the one-shot lane stays gated OFF (future-start law)
        expect(elements().some(el => el.src.includes('/audio/crit.wav'))).toBe(false);
    });
});