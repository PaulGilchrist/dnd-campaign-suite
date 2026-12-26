// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// ---------------------------------------------------------------------------
// dataLoader.test.js — behavior contract for src/services/ui/dataLoader.js.
//
// Disk census (fixture integrity): the fetch stub is URL-aware and serves the
// REAL bytes of public/data/** (path-existence-proven), so a route that points
// at the wrong file returns the wrong bytes and fails. Paths absent from disk
// honestly 404 — no fabricated disk bytes (#1462).
//
// Coverage map: per-loader URL routing law (ROUTE_TABLE), ruleset-version
// guards (loadData silent-collapse onto 5e vs loadSpells/loadManeuvers loud
// refusal), cache law (shared-reference identity, in-flight dedupe,
// clearDataCache deep-clone safety), failure arms (HTTP 500 / network reject /
// ok:true HTML; the optional-404 backgrounds lane), entity lookups
// (name/index/miss/falsy), sync getters, loadSkills derivation, and the
// maneuvers.json content census — the only test that reads the real disk
// bytes (every consumer lane mocks this module).
// ---------------------------------------------------------------------------
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
    loadClassData,
    loadRaceData,
    loadBackgroundData,
    getCachedBackgroundData,
    loadFeatData,
    loadValidationRules,
    getCachedPointBuyCosts,
    fetchClassData,
    fetchRaceData,
    fetchSubraceData,
    fetchBackgroundData,
    fetchFeatData,
    loadAbilityScores,
    loadEquipment,
    loadMonsters,
    loadMagicItems,
    loadFightingStyles,
    loadSpellData,
    loadManeuvers,
    loadSpells,
    loadSkills,
    loadWildMagicSurgeTable,
    loadConditions,
    loadActions,
    loadTravelRouteArchetypes,
    loadTravelRouteKnowledge,
    loadTravelEvents,
    loadTravelChallenges,
    clearDataCache,
    getCacheState
} from './dataLoader.js';

// ---------------------------------------------------------------------------
// Disk census (fixture integrity): the routing map is derived from REAL disk
// existence of public/data/ and public/data/2024/, never from memory. The
// fetch stub is URL-aware and serves the actual file bytes (memoized), so a
// route that points at the wrong file returns the wrong bytes and fails.
// Paths absent from disk honestly 404 — no fabricated-disk-bytes (#1462).
// ---------------------------------------------------------------------------
const publicRoot = path.resolve(process.cwd(), 'public'); // vitest cwd = repo root
const dataRoot = path.join(publicRoot, 'data');
const sharedOnDisk = new Set(fs.readdirSync(dataRoot).filter(f => f.endsWith('.json')));
const v2024OnDisk = new Set(fs.readdirSync(path.join(dataRoot, '2024')).filter(f => f.endsWith('.json')));

function existsOnDisk(url) {
    if (url.startsWith('/data/2024/')) return v2024OnDisk.has(url.slice('/data/2024/'.length));
    if (url.startsWith('/data/')) return sharedOnDisk.has(url.slice('/data/'.length));
    return false;
}

const realBytesMemo = new Map();
function realData(url) {
    if (!realBytesMemo.has(url)) {
        realBytesMemo.set(url, JSON.parse(fs.readFileSync(path.join(publicRoot, url), 'utf8')));
    }
    return realBytesMemo.get(url);
}

function jsonResponse(data) {
    return {
        ok: true,
        status: 200,
        headers: new Map([['content-type', 'application/json']]),
        json: async () => data
    };
}

function htmlResponse(status) {
    return {
        ok: false,
        status,
        headers: new Map([['content-type', 'text/html']]),
        json: async () => { throw new Error(`stub refuses to parse non-JSON body for ${status}`); }
    };
}

describe('dataLoader', () => {
    let fetchMock;

    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        // URL-aware stub: exact-bytes-per-path, honest 404s off the disk census.
        fetchMock = vi.fn(async (url) => (existsOnDisk(url) ? jsonResponse(realData(url)) : htmlResponse(404)));
        vi.stubGlobal('fetch', fetchMock);
        clearDataCache();
    });

    afterEach(() => {
        clearDataCache(); // protect sibling lanes from leaked disk-byte caches
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    describe('routing law (getDataPath + fixed shared paths)', () => {
        // Every routed filename is disk-existence-proven; per-URL bytes are
        // distinguishable because each path serves only its own real file.
        const ROUTE_TABLE = [
            ['loadClassData() default ruleset', () => loadClassData(), '/data/classes.json'],
            ['loadClassData("2024")', () => loadClassData('2024'), '/data/2024/classes.json'],
            ['loadRaceData("5e")', () => loadRaceData('5e'), '/data/races.json'],
            ['loadRaceData("2024")', () => loadRaceData('2024'), '/data/2024/races.json'],
            ['loadFeatData("5e")', () => loadFeatData('5e'), '/data/feats.json'],
            ['loadFeatData("2024")', () => loadFeatData('2024'), '/data/2024/feats.json'],
            ['loadSpells("5e")', () => loadSpells('5e'), '/data/spells.json'],
            ['loadSpells("2024")', () => loadSpells('2024'), '/data/2024/spells.json'],
            ['loadBackgroundData("2024")', () => loadBackgroundData('2024'), '/data/2024/backgrounds.json'],
            ['loadManeuvers("2024")', () => loadManeuvers('2024'), '/data/2024/maneuvers.json'],
            ['loadManeuvers("5e")', () => loadManeuvers('5e'), '/data/maneuvers.json'],
            ['loadAbilityScores()', () => loadAbilityScores(), '/data/ability-scores.json'],
            ['loadEquipment() shared-only', () => loadEquipment(), '/data/equipment.json'],
            ['loadMonsters() shared-only', () => loadMonsters(), '/data/monsters.json'],
            ['loadMagicItems() shared-only', () => loadMagicItems(), '/data/magic-items.json'],
            ['loadFightingStyles() shared-only', () => loadFightingStyles(), '/data/fighting-styles.json'],
            ['loadConditions() shared-only', () => loadConditions(), '/data/conditions.json'],
            ['loadActions() shared-only', () => loadActions(), '/data/actions.json'],
            ['loadTravelRouteArchetypes() shared-only', () => loadTravelRouteArchetypes(), '/data/travel-route-archetypes.json'],
            ['loadTravelRouteKnowledge() shared-only', () => loadTravelRouteKnowledge(), '/data/travel-route-knowledge.json'],
            ['loadTravelEvents() shared-only', () => loadTravelEvents(), '/data/travel-events.json'],
            ['loadTravelChallenges() shared-only', () => loadTravelChallenges(), '/data/travel-challenges.json']
        ];

        it.each(ROUTE_TABLE)('%s requests its exact disk-proven URL and returns that file bytes', async (_label, call, url) => {
            expect(existsOnDisk(url), `${url} must exist on disk`).toBe(true);
            const result = await call();
            expect(result).toBe(realData(url));
            expect(fetchMock).toHaveBeenCalledTimes(1);
            expect(fetchMock).toHaveBeenCalledWith(url);
            clearDataCache(); // next row must fetch its own path
            fetchMock.mockClear();
        });

        it('loadValidationRules unwraps the version-keyed wrapper file for each ruleset', async () => {
            // Disk census: BOTH rules-validation.json files are top-keyed by ruleset.
            const raw5e = realData('/data/rules-validation.json');
            const raw24 = realData('/data/2024/rules-validation.json');
            expect(Object.keys(raw5e).sort()).toStrictEqual(['2024', '5e']);
            expect(Object.keys(raw24)).toStrictEqual(['2024']);

            const v5e = await loadValidationRules('5e');
            expect(v5e).toBe(raw5e['5e']); // unwrapped identity, not the raw wrapper
            expect(v5e).not.toBe(raw5e);
            expect(Object.keys(v5e).sort()).toStrictEqual(['ability_score_max', 'background_languages', 'feats', 'level_range', 'point_buy']);

            const v24 = await loadValidationRules('2024');
            expect(v24).toBe(raw24['2024']);
            expect(fetchMock).toHaveBeenCalledTimes(2);
            expect(fetchMock.mock.calls.map(c => c[0])).toStrictEqual(['/data/rules-validation.json', '/data/2024/rules-validation.json']);
        });

        it('loadWildMagicSurgeTable parses real disk ranges to numbers (leading zeros) and caches the parse', async () => {
            const raw = realData('/data/wild-magic-surge.json');
            const table = await loadWildMagicSurgeTable();
            expect(table).toHaveLength(raw.length);
            // Disk head row is "01-04" -> Number coercion strips the leading zero.
            expect(table[0]).toStrictEqual({ min: 1, max: 4, effect: raw[0].effect });
            expect(table.every(e => typeof e.min === 'number' && typeof e.max === 'number' && typeof e.effect === 'string')).toBe(true);
            expect(await loadWildMagicSurgeTable()).toBe(table); // cached shared reference
            expect(fetchMock).toHaveBeenCalledTimes(1);
        });

        it('collapses undefined / unknown / trailing-slash versions onto the 5e route via one cache entry', async () => {
            const disk = realData('/data/classes.json');
            expect(await loadClassData()).toBe(disk);           // undefined -> guard -> 5e
            expect(await loadClassData('invalid')).toBe(disk);  // unknown version -> guard -> 5e
            expect(await loadClassData('2024/')).toBe(disk);    // "2024/" !== "2024" -> guard -> 5e
            expect(fetchMock).toHaveBeenCalledTimes(1);            // all three share the one 5e cache entry
            expect(fetchMock).toHaveBeenCalledWith('/data/classes.json');
        });

        it('loadSpells/loadManeuvers guard unknown versions loudly: exact console.error, honest [], zero fetches', async () => {
            // Unknown versions are INVALID input for the versioned loaders: log
            // loudly, refuse with [], fetch nothing. (loadData's sibling guard
            // instead collapses invalid versions onto 5e — pinned in the
            // "collapses undefined / unknown / trailing-slash" test above.)
            await expect(loadSpells('invalid')).resolves.toStrictEqual([]);
            await expect(loadSpells('2024/')).resolves.toStrictEqual([]);
            await expect(loadManeuvers('invalid')).resolves.toStrictEqual([]);
            expect(fetchMock).not.toHaveBeenCalled();
            expect(console.error.mock.calls.map(c => c[0])).toStrictEqual([
                '[dataLoader] Unknown ruleset version "invalid" passed to loadSpells — refusing with []',
                '[dataLoader] Unknown ruleset version "2024/" passed to loadSpells — refusing with []',
                '[dataLoader] Unknown ruleset version "invalid" passed to loadManeuvers — refusing with []'
            ]);
        });

        it('the 5e maneuvers route serves the full 16-row 2014 Battle Master disk set (content census)', async () => {
            // The ONLY test that reads the real /data/maneuvers.json bytes —
            // every consumer lane mocks the loader. The name-set pin is the
            // strongest form: a deleted, renamed, or duplicated row fails here
            // (the selection modal validates picks against these names). The
            // two face pins are the mechanics tokens the executor/declaration
            // lanes dispatch on (Evasive Footwork = the movement-lane AC-bonus
            // rider; Lunging Attack = the pre-roll declaration token + reach
            // grant) — tokens, not copy: book-text edits to descriptions must
            // not break the census. Route + cache identity are pinned by the
            // ROUTE_TABLE row and the cache-law tests, so not re-asserted.
            const maneuvers = await loadManeuvers();
            expect(maneuvers.map(m => m.name).sort()).toStrictEqual([
                "Commander's Strike", 'Disarming Attack', 'Distracting Strike', 'Evasive Footwork',
                'Feinting Attack', 'Goading Attack', 'Lunging Attack', 'Maneuvering Attack',
                'Menacing Attack', 'Parry', 'Precision Attack', 'Pushing Attack', 'Rally',
                'Riposte', 'Sweeping Attack', 'Trip Attack',
            ]);
            expect(maneuvers.find(m => m.name === 'Evasive Footwork')).toMatchObject({
                actionType: 'movement',
                effect: 'ac_bonus_while_moving',
                dieExpression: 'superiority_die',
            });
            expect(maneuvers.find(m => m.name === 'Lunging Attack')).toMatchObject({
                actionType: 'attack_rider',
                trigger: 'melee_weapon_attack_declaration',
                declarationReachFeet: 5,
                damageBonus: true,
                dieExpression: 'superiority_die',
            });
        });
    });

    describe('cache law', () => {
        it('shared version-agnostic loaders cache by shared reference: repeat calls fetch zero times', async () => {
            // Sequential repeat-call identity for the versioned lane (classes)
            // is already pinned by the "collapses undefined / unknown /
            // trailing-slash versions" test — one 5e entry, one fetch.
            const equipment = await loadEquipment();
            expect(await loadEquipment()).toBe(equipment);

            const monsters = await loadMonsters();
            expect(await loadMonsters()).toBe(monsters);

            expect(fetchMock.mock.calls.map(c => c[0])).toStrictEqual([
                '/data/equipment.json',
                '/data/monsters.json'
            ]);
        });

        it('in-flight dedupe: concurrent callers share ONE fetch; spells dedupe per version with no cross-version bleed', async () => {
            const [a, b] = await Promise.all([loadClassData('5e'), loadClassData('5e')]);
            expect(fetchMock).toHaveBeenCalledTimes(1); // dedupe HITS
            expect(a).toBe(b);                          // one shared promise, one parse

            fetchMock.mockClear();
            const [s1, s2] = await Promise.all([loadSpells('5e'), loadSpells('5e')]);
            expect(fetchMock).toHaveBeenCalledTimes(1); // live version-tagged dedupe here
            expect(s1).toBe(s2);
            expect(s1).toBe(realData('/data/spells.json'));

            clearDataCache();
            fetchMock.mockClear();
            const [v5, v24] = await Promise.all([loadSpells('5e'), loadSpells('2024')]);
            expect(fetchMock.mock.calls.map(c => c[0])).toStrictEqual(['/data/spells.json', '/data/2024/spells.json']);
            expect(v5).toBe(realData('/data/spells.json'));       // no wrong-file bleed
            expect(v24).toBe(realData('/data/2024/spells.json'));
            const [c5, c24] = await Promise.all([loadSpells('5e'), loadSpells('2024')]);
            expect(c5).toBe(v5);
            expect(c24).toBe(v24);
            expect(fetchMock).toHaveBeenCalledTimes(2); // both versions cached independently
        });

        it('clearDataCache empties every lane of every version; every lane refetches; getCacheState is a fresh deep clone', async () => {
            await loadClassData('5e');
            await loadSpells('2024');
            await loadEquipment();

            const before = getCacheState();
            expect(before['5e'].classes).not.toBeNull();
            expect(before['2024'].spells).not.toBeNull();

            before['5e'].classes = 'POISON'; // mutating the clone must not poison the cache
            expect(getCacheState()['5e'].classes).not.toBe('POISON');

            clearDataCache();
            const after = getCacheState();
            expect(Object.keys(after).sort()).toStrictEqual(['2024', '5e']);
            for (const slot of Object.values(after)) {
                for (const value of Object.values(slot)) {
                    expect(value).toBeNull(); // every lane of every version is cleared
                }
            }

            fetchMock.mockClear();
            expect(await loadClassData('5e')).toBe(realData('/data/classes.json'));
            expect(await loadSpells('2024')).toBe(realData('/data/2024/spells.json'));
            expect(await loadEquipment()).toBe(realData('/data/equipment.json'));
            expect(await loadAbilityScores()).toBe(realData('/data/ability-scores.json'));
            expect(fetchMock.mock.calls.map(c => c[0])).toStrictEqual([
                '/data/classes.json',
                '/data/2024/spells.json',
                '/data/equipment.json',
                '/data/ability-scores.json'
            ]);
        });
    });

    describe('failure arms', () => {
        it('non-optional failures — HTTP 500 and network reject: log loudly, resolve [], never cache', async () => {
            fetchMock.mockImplementation(async () => htmlResponse(500));
            expect(await loadClassData('5e')).toStrictEqual([]);
            expect(console.error).toHaveBeenCalledTimes(1);
            expect(console.error.mock.calls[0][0]).toBe('Error loading 5e classes.json:');
            expect(console.error.mock.calls[0][1]).toBeInstanceOf(Error);
            expect(console.error.mock.calls[0][1].message).toBe('Failed to load 5e classes.json from /data/classes.json');
            expect(await loadClassData('5e')).toStrictEqual([]);
            expect(fetchMock).toHaveBeenCalledTimes(2); // failure is a cache miss by law

            // Network-reject arm: the same catch swallows the throw to [] and logs it verbatim.
            const boom = new Error('network down');
            fetchMock.mockImplementation(async () => { throw boom; });
            await expect(loadClassData('5e')).resolves.toStrictEqual([]);
            expect(console.error).toHaveBeenCalledWith('Error loading 5e classes.json:', boom);
            expect(fetchMock).toHaveBeenCalledTimes(3); // reject is also never cached
        });

        it('optional backgrounds: real 404 for /data/backgrounds.json caches [] silently; HTTP 500 stays uncached', async () => {
            expect(existsOnDisk('/data/backgrounds.json')).toBe(false); // disk census proof of the optional lane
            const r1 = await loadBackgroundData('5e');
            expect(r1).toStrictEqual([]);
            expect(console.error).not.toHaveBeenCalled();
            const r2 = await loadBackgroundData('5e');
            expect(r2).toStrictEqual([]);               // cache hit: the cached [] (a distinct literal from r1's)
            expect(fetchMock).toHaveBeenCalledTimes(1); // second call: zero fetches

            fetchMock.mockImplementation(async () => htmlResponse(500));
            expect(await loadBackgroundData('2024')).toStrictEqual([]);
            expect(console.error).toHaveBeenCalledWith('Error loading 2024 backgrounds.json:', expect.anything());
            expect(await loadBackgroundData('2024')).toStrictEqual([]);
            expect(fetchMock).toHaveBeenCalledTimes(3); // optional 500 not cached: refetch each call
        });

        it('Vite-style ok:true text/html: non-optional throws to [] uncached; optional caches []', async () => {
            fetchMock.mockImplementation(async () => ({
                ok: true,
                status: 200,
                headers: new Map([['content-type', 'text/html']]),
                json: async () => { throw new Error('must never parse html body'); }
            }));

            expect(await loadClassData('5e')).toStrictEqual([]);
            expect(console.error.mock.calls[0][0]).toBe('Error loading 5e classes.json:');
            expect(console.error.mock.calls[0][1].message).toBe('Expected JSON but got text/html for 5e classes.json');
            await loadClassData('5e');
            expect(fetchMock).toHaveBeenCalledTimes(2); // non-optional HTML is not cached

            fetchMock.mockClear();
            console.error.mockClear();
            const b1 = await loadBackgroundData('2024'); // optional lane caches [] on non-JSON
            expect(b1).toStrictEqual([]);
            expect(await loadBackgroundData('2024')).toStrictEqual([]); // cached by value; hit proven by fetch count
            expect(fetchMock).toHaveBeenCalledTimes(1);
            expect(console.error).not.toHaveBeenCalled();
        });

        it('loadAbilityScores failure arm returns the six-ability constant fallback fresh each refetch', async () => {
            const boom = new Error('net down');
            fetchMock.mockImplementation(async () => { throw boom; });
            const r1 = await loadAbilityScores();
            expect(r1.map(a => a.full_name)).toStrictEqual(['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma']);
            expect(r1.every(a => Array.isArray(a.skills))).toBe(true);
            expect(console.error).toHaveBeenCalledWith('Error loading ability scores:', boom);
            const r2 = await loadAbilityScores();
            expect(r2).not.toBe(r1); // failure never enters sharedDataCache: distinct array
            expect(fetchMock).toHaveBeenCalledTimes(2);
        });
    });

    describe('entity lookups', () => {
        const LOOKUPS = [
            ['fetchClassData', fetchClassData, '/data/classes.json', '5e'],
            ['fetchRaceData', fetchRaceData, '/data/races.json', '5e'],
            ['fetchFeatData', fetchFeatData, '/data/feats.json', '5e'],
            ['fetchBackgroundData', fetchBackgroundData, '/data/2024/backgrounds.json', '2024']
        ];

        it.each(LOOKUPS)('%s matches by exact name then by index, misses to null, empty arg fetches nothing', async (label, fn, url, version) => {
            const entries = realData(url);
            expect(await fn(entries[0].name, version)).toBe(entries[0]);   // name arm
            expect(await fn(entries[1].index, version)).toBe(entries[1]);  // index arm (lowercase lookup string)
            expect(await fn('NotAnEntityAtAll', version)).toBeNull();      // miss arm
            const callsBefore = fetchMock.mock.calls.length;
            expect(await fn('', version)).toBeNull();                        // falsy-name guard
            expect(fetchMock).toHaveBeenCalledTimes(callsBefore);            // guard issued no fetch
        });

        it('fetchSubraceData searches nested 2024 subraces vs flat 5e top-level entries', async () => {
            const r24 = realData('/data/2024/races.json');
            const parent = r24.find(r => Array.isArray(r.subraces) && r.subraces.length > 0);
            expect(parent, 'disk census: 2024 races must nest subraces').toBeTruthy();
            expect(await fetchSubraceData(parent.subraces[0].name, '2024')).toBe(parent.subraces[0]); // nested arm
            expect(await fetchSubraceData('NotASubrace', '2024')).toBeNull();                          // nested miss

            const r5 = realData('/data/races.json');
            expect(await fetchSubraceData(r5[0].name, '5e')).toBe(r5[0]);                              // flat arm: top-level find
            expect(await fetchSubraceData('NotASubrace', '5e')).toBeNull();                            // flat miss
            expect(await fetchSubraceData('', '2024')).toBeNull();                                     // falsy guard

            expect(fetchMock.mock.calls.map(c => c[0])).toStrictEqual(['/data/2024/races.json', '/data/races.json']);
        });

        it('loadSpellData routes from playerStats.rules with a 5e default (falsy-map arms)', async () => {
            expect(await loadSpellData({ rules: '2024' })).toBe(realData('/data/2024/spells.json'));
            expect(await loadSpellData({})).toBe(realData('/data/spells.json'));        // rules undefined -> 5e
            expect(await loadSpellData(undefined)).toBe(realData('/data/spells.json')); // ?. guard -> 5e
            expect(await loadSpellData({ rules: '2024' })).toBe(realData('/data/2024/spells.json')); // cache hit
            expect(fetchMock.mock.calls.map(c => c[0])).toStrictEqual(['/data/2024/spells.json', '/data/spells.json']);
        });
    });

    describe('sync cache getters', () => {
        it('getCachedBackgroundData: null before load, disk bytes after 2024 load, [] passthrough after optional 404', async () => {
            expect(getCachedBackgroundData('2024')).toBeNull(); // unloaded
            expect(getCachedBackgroundData('bogus')).toBeNull(); // unknown version guard

            const notFound = await loadBackgroundData('5e'); // real 404 lane caches []
            expect(notFound).toStrictEqual([]);
            expect(getCachedBackgroundData('5e')).toStrictEqual([]); // cached [] is a distinct literal from the returned one

            await loadBackgroundData('2024');
            expect(getCachedBackgroundData('2024')).toBe(realData('/data/2024/backgrounds.json'));
        });

        it('getCachedPointBuyCosts unwraps the version-keyed cache to reach the real disk costs', async () => {
            expect(getCachedPointBuyCosts()).toBeNull(); // default arg, unloaded
            const raw = realData('/data/rules-validation.json');
            await loadValidationRules('5e'); // populates the RAW (version-keyed) cache
            // The cache stores the wrapper top-keyed by ruleset, so the getter must
            // read cached[version].point_buy.costs — not cached.point_buy (undefined).
            expect(raw.point_buy).toBeUndefined();
            expect(raw['5e'].point_buy.costs).toStrictEqual({ 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 });
            expect(getCachedPointBuyCosts('5e')).toBe(raw['5e'].point_buy.costs); // cached identity, zero fetches
            expect(getCachedPointBuyCosts('bogus')).toBeNull(); // unknown version guard
            expect(fetchMock).toHaveBeenCalledTimes(1); // only the one loadValidationRules fetch

            // 2024 lane: /data/2024/rules-validation.json is single-keyed by '2024'.
            const raw24 = realData('/data/2024/rules-validation.json');
            await loadValidationRules('2024');
            expect(getCachedPointBuyCosts('2024')).toBe(raw24['2024'].point_buy.costs);
            expect(fetchMock).toHaveBeenCalledTimes(2);
        });

        it('loadSkills derives pairs from real ability bytes and from the constant fallback on network failure', async () => {
            const derived = await loadSkills();
            // Disk ability-scores.json opens with Strength:[Athletics] — head bytes
            // distinguish the derived path from the alphabetical fallback head.
            expect(derived[0]).toStrictEqual({ name: 'Athletics', ability: 'Strength' });
            expect(derived.every(s => Object.keys(s).sort().join(',') === 'ability,name')).toBe(true);
            expect(await loadSkills()).toBe(derived); // cached shared reference
            expect(fetchMock).toHaveBeenCalledTimes(1);

            // Reject lane: loadAbilityScores swallows to its constant fallback and
            // loadSkills still derives normally (its own catch stays unreachable).
            clearDataCache(); // drop the byte caches so the reject actually hits fetch
            fetchMock.mockImplementation(async () => { throw new Error('net down'); });
            const offline = await loadSkills();
            expect(offline).toHaveLength(18);
            expect(offline[0]).toStrictEqual({ name: 'Athletics', ability: 'Strength' }); // derived from the constant ability fallback
            expect(offline).not.toBe(derived); // freshly derived, not the cleared cache
            expect(fetchMock).toHaveBeenCalledTimes(2); // 1 online ability fetch + 1 genuine rejected attempt
        });
    });
});
