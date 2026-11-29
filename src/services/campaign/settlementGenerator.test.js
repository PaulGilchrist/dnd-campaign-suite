// @maintained-by-ai 2026-11-27
/**
 * settlementGenerator lane — pure procedural settlement CREATION (the
 * settlementsService lane owns CRUD persistence).
 *
 * Disk-verbatim: the generator fetches six static /data/*.json name banks;
 * this suite serves the REAL disk files (cf. monsters.json disk-verbatim
 * pattern) instead of fabricated mini-tables. The old mock was canned —
 * 'A cluster of cottages.' etc. do not exist on disk — and omitted the
 * Mixed/Nomadic cultures, silently routing every town/city/metropolis name
 * through the Human fallback branch.
 *
 * Dice discipline: all randomness is pick/pickN/randomInt over Math.random
 * (seeded-vs-live: none — the module is fully live-random). Tests rig
 * constants with a vi spy (exact capture; vi.restoreAllMocks in afterEach
 * is the restore — avoids the historical raw-assignment restore poison) and
 * pin exact table-first (rig 0) / table-last (rig ~1) outputs plus exact
 * roll economies:
 *   village 21 = culture+name+flavor(3)+pop+featCount+feat(2)+threat
 *                +svcCount+types(1) | 1 service x 7 | rumorCount+rumors(1)
 *   city    83   metropolis 115 (+2 guild-resolve, drawn BEFORE each NPC's
 *                5 draws — guild services stay 9 total)   no-size path +1
 * Constant rigs are draw-order-blind (every draw same value), so one census
 * test swaps in an ALTERNATING keyed rig (odd draw 0 → table-first, even
 * draw ~1 → table-last, 23 draws) with every field's first/last assignment
 * pinned from disk: any adjacent draw swap flips two fields' parity and the
 * full-shape toEqual fails.
 *
 * Cache honesty: the module caches each fetch at module scope, so the suite
 * re-imports a FRESH instance per test (the previous file reset modules in
 * afterEach AFTER a static top-level import — caches were never actually
 * cleared between tests, so the "Dwarven.city = []" mutation there never
 * reached the generator). src/test/setup.js installs an inert global fetch;
 * this suite overrides it per-test with verbatim disk content and fails
 * loudly on any unmapped URL.
 *
 * Production caller (live): Settlements.jsx handleGenerateSettlement calls
 * generateSettlement(settlements) with NO options — the random-size lane
 * (first roll = SIZE_LABELS pick) is the production path and is pinned.
 * No timers, no Date.now in the module — procedural gen is clock-free.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

const DATA_FILES = [
  '/data/settlement-names.json',
  '/data/npc-names.json',
  '/data/settlement-descriptions.json',
  '/data/shop-names.json',
  '/data/guild-names.json',
  '/data/settlement-rumors.json',
];

// Verbatim disk content, parsed once.
const disk = Object.fromEntries(
  DATA_FILES.map((p) => [p, JSON.parse(readFileSync('public' + p, 'utf8'))])
);

let fetchSpy;

// Constant rig via vi.spyOn — capture happens inside the spy; afterEach's
// vi.restoreAllMocks is the restore. 0 → table-first, 0.999999 → table-last
// (arrays here are all < 1e6 long).
function riggedRandom(value) {
  return vi.spyOn(Math, 'random').mockReturnValue(value);
}

// Per-slot census rig (#1926): draw 1,3,5… land table-first, draw 2,4,6…
// table-last. A constant rig is draw-order-blind (every draw same value);
// this one pins WHICH draw feeds WHICH field by slot parity, so an
// off-by-one draw swap misassigns first/last on at least one field and the
// full-shape toEqual fails. ONE spy.
function alternatingRig() {
  let draw = 0;
  return vi.spyOn(Math, 'random').mockImplementation(() =>
    (++draw % 2 === 1 ? 0 : 0.999999)
  );
}

// Serve verbatim disk content; unknown URLs fail loudly (no unmocked holes).
// Tests pass an override map to shadow one file (e.g. the fallback ladder).
function serveDisk(overrides = {}) {
  return fetchSpy.mockImplementation(async (url) => {
    if (url in overrides) return { ok: true, json: async () => overrides[url] };
    if (!(url in disk)) throw new Error(`Unmocked fetch in settlementGenerator test: ${url}`);
    return { ok: true, json: async () => disk[url] };
  });
}

// Table-first village (rig 0), values verbatim from public/data/*.json.
const VILLAGE_FIRST = {
  name: 'Ashford',
  size: 'village',
  description:
    'A cluster of thatched-roof cottages circles a mossy stone well at the center of town. ' +
    'An ancient stone well at the village center, its rim worn smooth by generations of hands. ' +
    'A massive oak tree in the village green, said to be older than the village itself.',
  atmosphere: 'The smell of wood smoke and baking bread fills every lane.',
  government: 'A village elder, chosen by consensus of the founding families, settles disputes and leads meetings.',
  population: '50-100 souls',
  services: [
    {
      type: 'inn',
      name: 'Key & Ram',
      description: 'A quiet inn with clean rooms and a warm hearth. The rooms are modest but well-kept.',
    },
  ],
  notableNPCs: [
    {
      name: 'Adelaide',
      role: 'Innkeeper',
      description: 'The Innkeeper of Key & Ram. Known for fair dealing and a dry sense of humor.',
    },
  ],
  rumors: ['A merchant caravan went missing on the northern road three days ago.'],
  tags: 'village, human-culture, inn',
  notes: '',
  threat: 'Bandits from the nearby hills have been raiding outlying farms with increasing boldness.',
};

// Table-last metropolis (rig ~1). Guild coherence: resolveServiceName runs
// BEFORE buildNotableNpc, so the guild NPC's description and the service row
// carry the SAME resolved guild-names.json name (category pick and name pick
// both land last under this rig → smugglers last 'RustyHaven'). The
// pre-resolve shop-names guild pick is still drawn (roll economy unchanged);
// only its two resolve draws moved ahead of the NPC's role/race/gender/
// name/descriptor draws — order-blind under this constant rig.
const METRO_LAST = {
  name: 'Mizva Ultimate',
  size: 'metropolis',
  description:
    'The metropolis is built on the ruins of an older civilization. ' +
    'A great market square, paved with colored stone and dominated by a central fountain. ' +
    'The imperial walls, their battlements patrolled by the elite guard. ' +
    'A great bridge, its surface lined with shops and stalls, spanning the river. ' +
    "The imperial arsenal, where the realm's weapons and armor are manufactured.",
  atmosphere: "The metropolis's many bridges echo with footsteps.",
  government: 'A lord mayor appointed by the emperor governs with absolute authority.',
  population: '250,000+ souls',
  services: [
    { type: 'bank', name: 'The Federal Bank', description: 'The only bank in the region. Takes a percentage on all deposits but is considered trustworthy.' },
    { type: 'stable', name: "Undine's Pastures", description: 'A breeding stable known for quality warhorses. Premium prices for premium stock.' },
    { type: 'tailor', name: 'The Delicate Hem', description: 'A high-end tailor catering to the wealthy with custom fittings.' },
    { type: 'butcher', name: 'Ribmarket', description: 'The local butcher also sells leather and bones for craft projects.' },
    { type: 'bakery', name: 'The Toasty Roll', description: "A baker's shop that serves as an informal gathering place for morning gossip." },
    { type: 'alchemist', name: 'The Purple Potion', description: 'A renowned alchemist whose potions are sought across the region.' },
    { type: 'guild', name: 'RustyHaven', description: 'A guild hall that doubles as a social club. Fine drinks and finer conversation.' },
    { type: 'temple', name: 'Forest Garden', description: 'A controversial temple whose teachings draw both followers and critics.' },
    { type: 'magic_shop', name: 'Evocationhold', description: 'A hidden magic shop, accessible only through an unmarked door in an alley.' },
    { type: 'general_store', name: "Theron's Warehouse", description: 'A new general store struggling to compete with a larger supplier across town.' },
    { type: 'blacksmith', name: 'The Tempered Helm', description: 'An amateur blacksmith still learning the trade. Prices are low but the work is rough.' },
    { type: 'tavern', name: "Hadrian's Drinks", description: "A tavern famous for its house ale, brewed locally. The secret recipe is closely guarded." },
  ],
  notableNPCs: [
    { name: 'Zurgash', role: 'Factor', description: 'The Factor of The Federal Bank. Hardworking and tired, but always has time for a conversation.' },
    { name: 'Zurgash 2', role: 'Hostler', description: "The Hostler of Undine's Pastures. Hardworking and tired, but always has time for a conversation." },
    { name: 'Zurgash 3', role: 'Seamstress', description: 'The Seamstress of The Delicate Hem. Hardworking and tired, but always has time for a conversation.' },
    { name: 'Zurgash 4', role: 'Butcher', description: 'The Butcher of Ribmarket. Hardworking and tired, but always has time for a conversation.' },
    { name: 'Zurgash 5', role: 'shopkeeper', description: 'The shopkeeper of The Toasty Roll. Hardworking and tired, but always has time for a conversation.' },
    { name: 'Zurgash 6', role: 'Herbalist', description: 'The Herbalist of The Purple Potion. Hardworking and tired, but always has time for a conversation.' },
    // Guild NPC carries the RESOLVED smugglers-guild name — same name the
    // service row carries (resolve hoisted above the NPC build).
    { name: 'Zurgash 7', role: 'Lieutenant', description: 'The Lieutenant of RustyHaven. Hardworking and tired, but always has time for a conversation.' },
    { name: 'Zurgash 8', role: 'Cleric', description: 'The Cleric of Forest Garden. Hardworking and tired, but always has time for a conversation.' },
    { name: 'Zurgash 9', role: 'Warlock', description: 'The Warlock of Evocationhold. Hardworking and tired, but always has time for a conversation.' },
    { name: 'Zurgash 10', role: 'Proprietor', description: "The Proprietor of Theron's Warehouse. Hardworking and tired, but always has time for a conversation." },
    { name: 'Zurgash 11', role: 'Forge-master', description: 'The Forge-master of The Tempered Helm. Hardworking and tired, but always has time for a conversation.' },
    { name: 'Zurgash 12', role: 'Publican', description: "The Publican of Hadrian's Drinks. Hardworking and tired, but always has time for a conversation." },
  ],
  rumors: [
    'A merchant has begun selling goods on credit but collecting debts with hired muscle.',
    'The trading post at the crossroads is the only source of supplies for three days travel.',
    'A new law requires all goods passing through the town gate to be inspected, slowing trade.',
  ],
  tags: 'metropolis, nomadic-culture, bank, many-services',
  notes: '',
  threat: 'A dark power is awakening beneath the metropolis, and the ground trembles with its stirrings.',
};

describe('settlementGenerator', () => {
  let generateSettlement;

  beforeEach(async () => {
    // Fresh module instance → module-level fetch caches are genuinely empty.
    vi.resetModules();
    generateSettlement = (await import('./settlementGenerator.js')).generateSettlement;
    // Override setup.js's inert global fetch with verbatim disk content.
    fetchSpy = vi.spyOn(globalThis, 'fetch');
    serveDisk();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('data loading', () => {
    it('fetches the six /data name banks exactly once and caches across calls', async () => {
      riggedRandom(0.5);

      await generateSettlement([], { size: 'village' });
      expect(fetchSpy).toHaveBeenCalledTimes(6);
      expect(fetchSpy.mock.calls.map(([url]) => url)).toEqual(DATA_FILES);

      await generateSettlement([], { size: 'city' });
      expect(fetchSpy).toHaveBeenCalledTimes(6); // module cache, no refetch
    });
  });

  describe('table-first output (rig 0)', () => {
    it('produces the exact first-entry village with exact roll economy', async () => {
      const randomSpy = riggedRandom(0);

      const result = await generateSettlement([], { size: 'village' });

      expect(result).toEqual(VILLAGE_FIRST);
      // 12 head + 1 service x 7 + 2 rumor rolls
      expect(randomSpy).toHaveBeenCalledTimes(21);
    });

    it('production path (no options) rolls size as draw 1: village/22 at rig 0, metropolis/116 at rig ~1', async () => {
      // Settlements.jsx:601 calls generateSettlement(settlements) — no size.
      const randomSpy = riggedRandom(0);

      const first = await generateSettlement();
      expect(first.size).toBe('village'); // SIZE_LABELS[0]
      expect(first).toEqual(VILLAGE_FIRST);
      expect(randomSpy).toHaveBeenCalledTimes(22); // 21 + size pick

      // Same spy re-baselined (ONE spy per stub); mockClear resets the count
      // so the 116 pin is this generation's economy, not cumulative.
      randomSpy.mockReturnValue(0.999999);
      randomSpy.mockClear();
      const last = await generateSettlement();
      expect(last.size).toBe('metropolis'); // SIZE_LABELS[3]
      expect(last).toEqual(METRO_LAST);
      expect(randomSpy).toHaveBeenCalledTimes(116); // 115 + size pick
    });

    it('appends incrementing numbers to resolve settlement-name conflicts (no extra rolls)', async () => {
      const randomSpy = riggedRandom(0);

      // rig 0 names the village 'Ashford' (Human.village first, disk-verbatim)
      const result = await generateSettlement(
        [{ name: 'Ashford' }, { name: 'Ashford 2' }],
        { size: 'village' }
      );

      expect(result.name).toBe('Ashford 3');
      expect(randomSpy).toHaveBeenCalledTimes(21); // conflict loop is roll-free
    });
  });

  describe('table-last output (rig ~1)', () => {
    it('produces the exact last-entry metropolis: 12 services (inn dropped), guild resolved, NPC name increments', async () => {
      const randomSpy = riggedRandom(0.999999);

      const result = await generateSettlement([], { size: 'metropolis' });

      expect(result).toEqual(METRO_LAST);
      // 25 head + 12 services x 7 + 2 guild-resolve (before the NPC build)
      // + 4 rumor rolls — reordering moves the guild pair, it never changes
      // the economy.
      expect(randomSpy).toHaveBeenCalledTimes(115);
      // pickN from the tail skips the head type ('inn')
      expect(result.services.map((s) => s.type)).toEqual([
        'bank', 'stable', 'tailor', 'butcher', 'bakery', 'alchemist',
        'guild', 'temple', 'magic_shop', 'general_store', 'blacksmith', 'tavern',
      ]);
      // 12 NPCs all roll the same first name → 'Zurgash', 'Zurgash 2'…'Zurgash 12'
      expect(result.notableNPCs.map((n) => n.name)).toEqual([
        'Zurgash', 'Zurgash 2', 'Zurgash 3', 'Zurgash 4', 'Zurgash 5', 'Zurgash 6',
        'Zurgash 7', 'Zurgash 8', 'Zurgash 9', 'Zurgash 10', 'Zurgash 11', 'Zurgash 12',
      ]);
      // Guild coherence cross-check (already toEqual'd byte-exact above):
      // the NPC description name IS the service row's resolved guild-names.json
      // smugglers-last name — one name, both surfaces.
      expect(result.services[6].name).toBe(disk['/data/guild-names.json'].smugglers.at(-1));
      expect(result.notableNPCs[6].description).toContain(result.services[6].name);
    });
  });

  describe('per-slot draw census (alternating keyed rig)', () => {
    it('assigns every field to its parity slot: first/last mix across all 23 village draws', async () => {
      // Village, 1 service, 3 rumors = 23 draws. Odd draw → table-first,
      // even draw → table-last, so EVERY slot's fate is pinned: culture(1)
      // first, name(2) last, description(3) first, atmosphere(4) last,
      // government(5) first, population(6) last, featCount(7)=2,
      // featureA(8) last, featureB(9) first (of the spliced list — pins
      // splice order vs raw index), threat(10) last, svcCount(11)=1,
      // type(12) last='temple', shopName(13) first, svcDesc(14) last,
      // role(15) first, race(16) last='Half-Orc', gender(17→0)='female',
      // npcName(18) last, descriptor(19) first, rumorCount(20)=3,
      // rumors(21 first, 22 last, 23 next-first after two splices).
      // Swap ANY adjacent pair and at least one first/last flips → fail.
      const randomSpy = alternatingRig();
      const village = disk['/data/settlement-descriptions.json'].village;

      const result = await generateSettlement([], { size: 'village' });

      expect(result).toEqual({
        name: disk['/data/settlement-names.json'].Human.village.at(-1), // 'Chestwick'
        size: 'village',
        description:
          `${village.descriptions[0]} ${village.features.at(-1)} ${village.features[0]}`,
        atmosphere: village.atmospheres.at(-1),
        government: village.governments[0],
        population: '400-800 souls', // module POPULATION_RANGES.village last
        services: [
          {
            type: 'temple',
            name: disk['/data/shop-names.json'].temple[0], // 'Mercy & Throne'
            // module SERVICE_DESCRIPTIONS.temple last
            description: 'A controversial temple whose teachings draw both followers and critics.',
          },
        ],
        notableNPCs: [
          {
            name: disk['/data/npc-names.json']['Half-Orc'].female.at(-1), // 'Zagra'
            role: 'Priest', // module SERVICE_NPC_TYPES.temple first
            // module SERVICE_NPC_DESCRIPTORS first
            description: 'The Priest of Mercy & Throne. Known for fair dealing and a dry sense of humor.',
          },
        ],
        rumors: [
          disk['/data/settlement-rumors.json'].general[0],
          disk['/data/settlement-rumors.json'].trade_economy.at(-1), // merged-pool last
          disk['/data/settlement-rumors.json'].general[1], // merged-pool head after splice
        ],
        tags: 'village, human-culture, temple',
        notes: '',
        threat: village.threats.at(-1),
      });
      expect(randomSpy).toHaveBeenCalledTimes(23);
    });
  });

  describe('population table (module constants)', () => {
    it('maps each size to its exact population band (rig 0 = first, rig ~1 = last)', async () => {
      const randomSpy = riggedRandom(0);
      expect((await generateSettlement([], { size: 'village' })).population).toBe('50-100 souls');
      expect((await generateSettlement([], { size: 'town' })).population).toBe('800-1,500 souls');
      expect((await generateSettlement([], { size: 'city' })).population).toBe('5,000-12,000 souls');
      expect((await generateSettlement([], { size: 'metropolis' })).population).toBe('50,000-100,000 souls');

      randomSpy.mockReturnValue(0.999999); // same spy re-baselined
      expect((await generateSettlement([], { size: 'village' })).population).toBe('400-800 souls');
      expect((await generateSettlement([], { size: 'town' })).population).toBe('3,000-5,000 souls');
      expect((await generateSettlement([], { size: 'city' })).population).toBe('25,000-50,000 souls');
      expect((await generateSettlement([], { size: 'metropolis' })).population).toBe('250,000+ souls');
    });
  });

  describe('culture fallback ladder (fix#357 LOUD-but-returning)', () => {
    // Only Human.town survives: culture rolls 'Elven' (city pool last) →
    // names.Elven missing → names.Human.city missing → names.Human.town.
    // fix#357 flip: the #app no-fallbacks law makes every fallback leg LOUD —
    // producer census (settlement-names.json: all 5 cultures x 4 sizes non-empty)
    // proves a miss on real disk is key drift, so the leg is announced while it
    // still returns the fallback name. Result + roll economy pins are unchanged.
    const LADDER_NAMES = { Human: { town: ['Fallbackton'] } };

    it('walks culture → Human[size] → Human.town, announces the fallback leg, pins the result quiet-terminal', async () => {
      serveDisk({ '/data/settlement-names.json': LADDER_NAMES });
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const randomSpy = riggedRandom(0.999999);

      const result = await generateSettlement([], { size: 'city' });

      expect(result.name).toBe('Fallbackton');
      expect(result.tags).toBe('city, elven-culture, stable, many-services');
      expect(randomSpy).toHaveBeenCalledTimes(83); // city economy, unchanged by fallback
      // loud-leg flip: exactly one settlement-name announcement, naming the drift
      const nameLegCalls = errorSpy.mock.calls.filter(c => String(c[0]).includes('walking Human fallback'));
      expect(nameLegCalls).toHaveLength(1);
      expect(nameLegCalls[0][0]).toContain("culture 'Elven' has no 'city' name pool");
    });

    // (deleted: suffix-on-fallback-name test — the dedupe suffix loop lives
    // AFTER the culture/fallback branch merge in pickSettlementName; the
    // conflict-suffix pin on the primary path covers that shared code, and
    // the walk test above pins the fallback return value.)
    it('fix#357 loud-terminal: Human[size] present-but-empty [] routes through length-checked town arm and still returns (never pick([])===undefined)', async () => {
      // old `fallback[size] || fallback['town']` shape rode a present-empty []
      // terminal into an undefined name; new arms are length-checked, same walk.
      serveDisk({ '/data/settlement-names.json': { Elven: { city: [] }, Human: { city: [], town: ['Fallbackton'] } } });
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const randomSpy = riggedRandom(0.999999);

      const result = await generateSettlement([], { size: 'city' });

      expect(result.name).toBe('Fallbackton'); // pick of ['Fallbackton'] is index-exact
      expect(randomSpy).toHaveBeenCalledTimes(83); // guard consumes zero extra rolls
      expect(errorSpy).toHaveBeenCalled();
    });

    it('fix#357 loud-terminal: Human pools absent-or-empty across the ladder throws TypeError, no undefined-name settlement', async () => {
      // old pick([]) === undefined settlement name terminal; now announced + refused.
      serveDisk({ '/data/settlement-names.json': { Elven: { city: [] }, Human: { city: [], town: [] } } });
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      riggedRandom(0.999999);

      await expect(generateSettlement([], { size: 'city' })).rejects.toThrow(TypeError);
      expect(errorSpy.mock.calls.map(c => String(c[0])).some(m => m.includes('no non-empty settlement-name pool'))).toBe(true);
    });

    // (deleted: no-Human-bank-at-all leg — same !fallbackPool throw branch as
    // the absent-or-empty test above, which ALSO fires both announcements
    // (empty Elven.city triggers the 'walking Human fallback' line), and the
    // all-empty-arrays shape is the one that kills the old truthy-[] ||-chain
    // mutant; an absent Human bank survives that mutant unchanged.)
    it('rejects loudly (TypeError) on an unknown size instead of inventing data', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      riggedRandom(0);

      // No culture map for 'hamlet' → pick(undefined) throws; the generator
      // never silently fabricates a settlement for a size it doesn't know.
      await expect(generateSettlement([], { size: 'hamlet' })).rejects.toThrow(TypeError);
      // unknown size dies at the culture map, BEFORE the name ladder — zero fallback noise
      expect(errorSpy).not.toHaveBeenCalled();
    });
  });

  describe('real-disk quiet-preservation (fix#357)', () => {
    it('verbatim disk never touches a loud leg: full village and metropolis generations log ZERO console.error', async () => {
      // producer census pinned quiet: every culture x size bank is non-empty on disk,
      // so neither the settlement-name fallback nor the pickNpcName gender/race leg
      // fires. Authored-intent defaults stay silent (fix#357 preservation arm).
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const randomSpy = riggedRandom(0);
      await generateSettlement([], { size: 'village' });
      randomSpy.mockReturnValue(0.999999); // same spy re-baselined
      await generateSettlement([], { size: 'metropolis' });

      expect(errorSpy).not.toHaveBeenCalled();
    });

    it('fix#357 loud-but-returning NPC gender leg: present-empty race gender pool substitutes announced male pool; exhausted race bank throws', async () => {
      // Constant 0.42 rig: settlement head rolls all land mid-table; decisive pins —
      // pickNpcName race idx floor(.42*6)=2 'Dwarf', gender .42<=.5 'female'.
      // (a) Dwarf.female present-empty (synthetic drift): the leg is ANNOUNCED and
      // still returns from Dwarf.male — pre-fix the terminal `|| []` leaked undefined.
      serveDisk({ '/data/npc-names.json': { ...disk['/data/npc-names.json'], Dwarf: { male: ['Durry'], female: [] } } });
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      riggedRandom(0.42);

      const result = await generateSettlement([], { size: 'village' });

      const subCalls = errorSpy.mock.calls.filter(c => String(c[0]).includes('substituted male pool'));
      expect(result.services.length).toBeGreaterThan(0);
      expect(subCalls.length).toBe(result.notableNPCs.filter(n => n.name.startsWith('Durry')).length);
      expect(subCalls.length).toBeGreaterThan(0);
      expect(result.notableNPCs.every(n => n.name !== 'undefined')).toBe(true);
    });

    it('fix#357 loud-terminal NPC leg: empty npc-names bank throws TypeError, no unnamed NPC', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      serveDisk({ '/data/npc-names.json': {} });
      riggedRandom(0.42);

      await expect(generateSettlement([], { size: 'village' })).rejects.toThrow(TypeError);
      expect(errorSpy.mock.calls.map(c => String(c[0])).some(m => m.includes('no non-empty name pool for race'))).toBe(true);
    });
  });
});
