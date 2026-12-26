// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-12
/**
 * musicConfig lane — GM ambient-music mood catalogue (INLINE literal config;
 * no disk JSON: nothing under public/ named music/audio, so the shipped
 * bytes below ARE the law, pinned verbatim).
 *
 * Domain boundary (server-first): this is a UI-presentation/config surface,
 * NOT game state. Persistence of overrides/volume lives in the CALLER
 * (MusicPlayer.jsx writes runtime-store key 'music' via useSyncedState,
 * covered at the UI lane in MusicPlayer.test.jsx). This file pins the config
 * contract the player consumes: catalogue bytes + well-formedness, mood
 * lookup, override precedence + defensive-copy law, frozen-catalogue
 * enforcement, YouTube-id extraction (paste editor), campaign categories,
 * and the volume default.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { MOODS, DEFAULT_VOLUME, getMood, getTracksForMood, extractVideoId, buildMoodList, makeCategoryKey, dedupeTitle, DEFAULT_CUSTOM_ICON } from './musicConfig.js';

const ID = 'q9yaKpYS9qc'; // real town-track id, also the fixture for URL parsing

describe('DEFAULT_VOLUME', () => {
  it('is 0.6 — seeds musicTransport DEFAULT_MUSIC.volume and the player slider', () => {
    expect(DEFAULT_VOLUME).toBe(0.6);
  });
});

describe('MOODS catalogue — shipped inline bytes verbatim', () => {
  it('is exactly the five-mood starter catalogue', () => {
    expect(MOODS).toStrictEqual([
      {
        key: 'town',
        label: 'Town',
        icon: 'fa-house-chimney',
        tracks: [
          { kind: 'local', src: '/audio/town-theme.mp3', title: 'Town Theme | Harps & Recorders (Cynic Music, CC0)' },
          { kind: 'local', src: '/audio/fishing-village.mp3', title: 'Fishing Village | Warm Atmosphere (Man of Steel, CC0)' },
          { kind: 'youtube', src: 'q9yaKpYS9qc', title: 'Village | D&D/TTRPG Ambience (Bardify)' },
          { kind: 'youtube', src: 'o-b5nMCj5hI', title: 'Medieval City Sounds | Market Day (Danny Fortress Fantasy Music)' }
        ]
      },
      {
        key: 'outdoors',
        label: 'Outdoors',
        icon: 'fa-tree',
        tracks: [
          { kind: 'local', src: '/audio/birds-wind.mp3', title: 'Birds & Wind | Long Ambient Bed (Spring-Spring, CC0)' },
          { kind: 'local', src: '/audio/forest-ambience.mp3', title: 'Forest Ambience | Seamless Loop (Tiny Worlds, CC0)' },
          { kind: 'youtube', src: '6Em9tLXbhfo', title: 'D&D Ambience - Forest Daytime (Sword Coast Soundscapes)' },
          { kind: 'youtube', src: '4Y6n-1XQSfE', title: 'Mysterious Forest | D&D/TTRPG Music (Bardify)' }
        ]
      },
      {
        key: 'combat',
        label: 'Combat',
        icon: 'fa-khanda',
        tracks: [
          { kind: 'local', src: '/audio/battle-theme.mp3', title: 'Battle Theme | Orchestral Tension (Wolfgang, CC0)' },
          { kind: 'local', src: '/audio/determined-pursuit.mp3', title: 'Determined Pursuit | Loopable Battle Cue (Emma Ma, CC0)' },
          { kind: 'youtube', src: 't3B802PIuB0', title: 'D&D/RPG Combat Music Mix (Travis Savoie)' },
          { kind: 'youtube', src: 'rfC3wkZ43Jg', title: 'Born For This | Epic Orchestral Battle Music (Epic Music Mix)' }
        ]
      },
      {
        key: 'dungeon',
        label: 'Dungeon',
        icon: 'fa-dungeon',
        tracks: [
          { kind: 'local', src: '/audio/dungeon-ambient.mp3', title: 'Dungeon Ambience | Wind & Drips (Jaggedstone, CC0)' },
          { kind: 'local', src: '/audio/forgotten-tomb.mp3', title: 'Forgotten Tomb | Dark Ambience (Kindland, CC0)' },
          { kind: 'youtube', src: 'bxoRRobHtGM', title: 'Dark Dungeon Ambience (AMBIENT METHOD)' },
          { kind: 'youtube', src: 'W2NAblVD70Q', title: 'Dungeon of the Dark Pyramid (Soundscapes & Ambience)' }
        ]
      },
      {
        key: 'tavern',
        label: 'Tavern',
        icon: 'fa-beer-mug-empty',
        tracks: [
          { kind: 'local', src: '/audio/old-tower-inn.mp3', title: 'The Old Tower Inn | Medieval Tavern (Randommind, CC0)' },
          { kind: 'youtube', src: 'vyg5jJrZ42s', title: 'Medieval Fantasy Tavern (Daydreaming of Persephone)' },
          { kind: 'youtube', src: '2P8J7Cx1plA', title: 'Medieval Tavern Ambience (Fantasy Music Studio)' }
        ]
      }
    ]);
  });

  it('bundled CC0 beds head every mood, exist on disk, and every id round-trips the parser', () => {
    // Item 3b bundled-bed law: every starter mood OPENS with at least one
    // root-absolute /audio/ local bed (an offline table's first-boot autoplay
    // lands on a bundled file), and every bundled src exists on disk next to
    // its CREDITS.md provenance record. MusicPlayer feeds catalogue ids
    // through extractVideoId in parseTrackList — an id failing the 11-char
    // law would silently vanish from playback; local rows ride the <audio>
    // arm and must be well-formed /audio/ srcs.
    const BUNDLED_SRC = /^\/audio\/[a-z0-9][a-z0-9-]*\.mp3$/;
    const ids = [];
    for (const mood of MOODS) {
      expect(mood.tracks[0].kind, mood.key).toBe('local');
      const bundled = mood.tracks.filter(t => t.kind === 'local');
      expect(bundled.length, mood.key).toBeGreaterThan(0);
      for (const track of mood.tracks) {
        ids.push(track.src);
        if (track.kind === 'youtube') {
          expect(extractVideoId(track.src), track.src).toBe(track.src);
        } else {
          expect(track.src, mood.key).toMatch(BUNDLED_SRC);
          expect(
            fs.existsSync(path.join(process.cwd(), 'public', track.src)),
            `bundled bed ${track.src} must be committed under public/`
          ).toBe(true);
        }
      }
    }
    expect(fs.existsSync(path.join(process.cwd(), 'public/audio/CREDITS.md'))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length); // no duplicate sources
  });
});

describe('getMood', () => {
  it('returns the exact catalogue object, null for misses (case-sensitive, falsy-safe)', () => {
    expect(getMood('town')).toBe(MOODS[0]);
    expect(getMood('tavern')).toBe(MOODS[4]);
    expect(getMood('Town')).toBeNull(); // keys are lowercase; no fold
    expect(getMood('nope')).toBeNull();
    expect(getMood('')).toBeNull();
    expect(getMood(null)).toBeNull();
    expect(getMood(undefined)).toBeNull();
    expect(getMood(0)).toBeNull();
  });
});

describe('getTracksForMood — override precedence law', () => {
  it('override arrays win by identity, even for keys outside the catalogue', () => {
    const override = [{ kind: 'youtube', src: 'aaaaaaaaaaa', title: 'Custom' }];
    expect(getTracksForMood('town', { town: override })).toBe(override); // caller-owned: not copied
    // quirk pinned: overrides are consulted BEFORE catalogue lookup, so a
    // fabricated mood key with a non-empty array still resolves.
    expect(getTracksForMood('nope', { nope: override })).toBe(override);
  });

  it('catalogue fallback returns a defensive COPY — content-equal, never the live array', () => {
    const town = getMood('town').tracks;
    for (const overrides of [null, undefined, {}, { town: [] }]) {
      // fix#352(c): equal-by-content but NOT the catalogue array itself —
      // handing out the live ref was the pollution surface.
      const result = getTracksForMood('town', overrides);
      expect(result).not.toBe(town);
      expect(result).toEqual(town);
    }
    // Array.isArray guard: truthy non-array overrides must NOT be returned
    // (dropping the guard returns the raw value — MusicPlayer would then
    // crash on .map in selectMood).
    for (const junk of ['q9yaKpYS9qc', { 0: 'x' }, 0, false, '']) {
      expect(getTracksForMood('town', { town: junk })).toEqual(town);
    }
    // Two calls hand back EQUAL but DISTINCT arrays (copy law).
    const a = getTracksForMood('town', {});
    const b = getTracksForMood('town', {});
    expect(a).not.toBe(b);
    expect(a).toEqual(b);
    // Unknown mood, no override: fresh empty array (blocks selectMood via
    // its length===0 console.error arm).
    expect(getTracksForMood('nope', null)).toEqual([]);
    expect(getTracksForMood('nope', { town: [] })).toEqual([]);
  });
});

describe('frozen config law (fix#352(c)) — mutation throws, pollution impossible', () => {
  it('mutating the frozen catalogue throws TypeError (strict ES-module scope)', () => {
    // fix#352(c) deep-froze rows/tracks/moods/MOODS; ES modules are ALWAYS
    // strict mode, so a frozen-target write THROWS rather than silently
    // failing — the throw itself is the enforcement. Rows are frozen shared
    // refs, so even the defensive copy isolates by row immutability.
    expect(() => MOODS.push({ key: 'x' })).toThrow(TypeError);
    expect(() => { MOODS[0] = null; }).toThrow(TypeError);
    expect(() => { getMood('town').label = 'LOL'; }).toThrow(TypeError);
    expect(() => getMood('town').tracks.push({ kind: 'youtube', src: 'abuseabuse1' })).toThrow(TypeError);
    expect(() => { getMood('town').tracks[0].title = 'rewritten'; }).toThrow(TypeError);
    expect(MOODS).toHaveLength(5); // untouched after every attempted abuse
  });
});

describe('extractVideoId — GM paste-editor parser', () => {
  it('accepts raw ids and every supported YouTube URL shape', () => {
    expect(extractVideoId(ID)).toBe(ID);
    expect(extractVideoId(`  ${ID}  `)).toBe(ID); // trim arm
    expect(extractVideoId('Q9yaKpYS9qc')).toBe('Q9yaKpYS9qc'); // case preserved
    expect(extractVideoId(`https://www.youtube.com/watch?v=${ID}`)).toBe(ID);
    expect(extractVideoId(`https://www.youtube.com/watch?v=${ID}&list=PL123`)).toBe(ID);
    expect(extractVideoId(`https://youtu.be/${ID}?si=abc`)).toBe(ID);
    expect(extractVideoId(`https://www.youtube.com/embed/${ID}`)).toBe(ID);
    expect(extractVideoId(`https://music.youtube.com/watch?v=${ID}`)).toBe(ID);
    // Trust-gate accepts: bare host, real subdomains, and spec-level
    // case-insensitivity (URL.hostname lowercases — no code folding).
    expect(extractVideoId(`https://youtube.com/watch?v=${ID}`)).toBe(ID);
    expect(extractVideoId(`https://m.youtube.com/watch?v=${ID}`)).toBe(ID);
    expect(extractVideoId(`HTTPS://WWW.YOUTUBE.COM/watch?v=${ID}`)).toBe(ID);
  });

  it('rejects non-strings, malformed ids, and lookalike hosts (#1544 exact-host gate)', () => {
    for (const junk of [null, undefined, '', 0, false, NaN, {}, [], 42]) {
      expect(extractVideoId(junk)).toBeNull();
    }
    expect(extractVideoId('q9yaKpYS9q')).toBeNull(); // 10 chars
    expect(extractVideoId(`${ID}!`)).toBeNull(); // 12 chars / illegal char
    expect(extractVideoId('not a url')).toBeNull(); // unparseable, guarded (no throw)
    expect(extractVideoId('https://example.com/watch?v=q9yaKpYS9qc')).toBeNull();
    expect(extractVideoId('https://youtu.be/')).toBeNull();
    expect(extractVideoId(`https://youtu.be/${ID}/extra`)).toBeNull(); // pathname not exact-match
    expect(extractVideoId('https://www.youtube.com/watch?v=sh0rt')).toBeNull();
    expect(extractVideoId('https://www.youtube.com/embed/short')).toBeNull();
    // SECURITY (#1544): the gate is exact host or leading-dot suffix — a
    // bare endsWith('youtube.com') once accepted glued-label lookalikes
    // (notyoutube.com / evilyoutube.com returned their ids through it).
    // Null is the caller's drop signal — MusicPlayer.parseTrackList
    // .filter(Boolean)s it (no track queued).
    for (const evil of [
      'notyoutube.com',
      'totallynotyoutube.com',
      'evilyoutube.com',
      'fakeyoutube.com',
      'fakeyoutube.co',
      'youtube.com.attacker.net',
      'youtube.com.evil.io'
    ]) {
      expect(extractVideoId(`https://${evil}/watch?v=${ID}`), evil).toBeNull();
      expect(extractVideoId(`https://${evil}/embed/${ID}`), evil).toBeNull();
    }
    expect(extractVideoId(`https://notyoutu.be/${ID}`)).toBeNull();
    expect(extractVideoId(`https://youtu.be.evil.io/${ID}`)).toBeNull();
  });
});

/* Campaign-specific categories (improve 2026-11-07) — merged catalogue
 * builder and collision-safe key slugger. */
describe('buildMoodList — merged starter + campaign catalogue', () => {
  afterEach(() => vi.restoreAllMocks());

  it('no custom categories: the five built-ins, marked custom:false, NEW array', () => {
    for (const input of [undefined, null, {}, 'junk', 0]) {
      const list = buildMoodList(input);
      expect(list).toHaveLength(5);
      expect(list).not.toBe(MOODS);
      expect(list.map(m => m.key)).toEqual(MOODS.map(m => m.key));
      expect(list.every(m => m.custom === false)).toBe(true);
    }
  });

  it('appends custom entries: label trimmed, missing icon falls back to DEFAULT_CUSTOM_ICON', () => {
    const list = buildMoodList({
      'custom-crypt': { label: 'Crypt', icon: 'fa-skull' },
      'custom-x': { label: '  Underdark  ' }
    });
    expect(list).toHaveLength(7);
    expect(list[5]).toEqual({ key: 'custom-crypt', label: 'Crypt', icon: 'fa-skull', custom: true });
    expect(list[6]).toEqual({ key: 'custom-x', label: 'Underdark', icon: DEFAULT_CUSTOM_ICON, custom: true });
  });

  it('built-in shadows and corrupt entries are skipped with console.error; valid ones land', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const list = buildMoodList({
      town: { label: 'My Town', icon: 'fa-skull' }, // shadows a built-in
      'custom-a': null,
      'custom-b': { label: '   ' },
      'custom-c': 'nope',
      'custom-ok': { label: 'Keeper' }
    });
    expect(list).toHaveLength(6);
    expect(list.find(m => m.key === 'town').label).toBe('Town'); // built-in wins
    expect(list[5].key).toBe('custom-ok');
    expect(consoleError).toHaveBeenCalledTimes(4); // 1 shadow + 3 corrupt
  });
});

describe('makeCategoryKey — slug + custom- prefix + collision suffixes', () => {
  it('slugifies the label under a custom- prefix', () => {
    expect(makeCategoryKey('Crypt Keeper')).toBe('custom-crypt-keeper');
    expect(makeCategoryKey('  Boss Fight!! ')).toBe('custom-boss-fight');
    expect(makeCategoryKey('The Under-dar_k')).toBe('custom-the-under-dar-k');
    expect(makeCategoryKey('café')).toBe('custom-caf'); // accents are non-alnum → separator
  });

  it('collisions with existing keys gain -2/-3/… suffixes; the prefix keeps built-ins collision-proof', () => {
    expect(makeCategoryKey('Town', ['town', 'custom-town'])).toBe('custom-town-2');
    expect(makeCategoryKey('crypt', ['custom-crypt'])).toBe('custom-crypt-2');
    expect(makeCategoryKey('crypt', ['custom-crypt', 'custom-crypt-2'])).toBe('custom-crypt-3');
  });

  it('returns null for non-strings and labels that slug to nothing', () => {
    for (const junk of [null, undefined, 42, {}, []]) {
      expect(makeCategoryKey(junk)).toBeNull();
    }
    expect(makeCategoryKey('   ')).toBeNull();
    expect(makeCategoryKey('!!!')).toBeNull();
  });
});

describe('dedupeTitle — seed-time collision suffixes (run-CE 2026-12-09)', () => {
  it('a free title passes through untouched; a missing taken-set is empty', () => {
    expect(dedupeTitle('ce-ambience', [])).toBe('ce-ambience');
    expect(dedupeTitle('ce-ambience', ['tavern-noise'])).toBe('ce-ambience');
    expect(dedupeTitle('audio')).toBe('audio');
  });

  it('a taken title gains  (2), the next collision  (3), …', () => {
    expect(dedupeTitle('ce-ambience', ['ce-ambience'])).toBe('ce-ambience (2)');
    expect(dedupeTitle('ce-ambience', ['ce-ambience', 'ce-ambience (2)'])).toBe('ce-ambience (3)');
    expect(dedupeTitle('ce-ambience', ['ce-ambience', 'ce-ambience (2)', 'ce-ambience (3)']))
      .toBe('ce-ambience (4)');
  });

  it('fills the lowest free slot only around a still-taken sibling — existing titles are never renumbered', () => {
    // Base removed but (2) still staged: a fresh base title is free, so it
    // stays plain; and with the base taken but (2) gone, (2) is the answer.
    expect(dedupeTitle('ce-ambience', ['ce-ambience (2)'])).toBe('ce-ambience');
    expect(dedupeTitle('ce-ambience', ['ce-ambience', 'ce-ambience (3)'])).toBe('ce-ambience (2)');
  });
});