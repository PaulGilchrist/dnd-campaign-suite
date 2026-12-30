// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-11
// Bridge lane (#976 adjudication): owns ONLY the combatSummary → generateLootSuggestions
// seam — null-roster guard, the campaign 'targetEffects' summon filter (party-source
// exclude, GM / unknown-source / non-npc / no-index keeps), the defeated-only death model
// (currentHp <= 0 pays; unknown HP reads as ALIVE), roster→{index,qty} aggregation, and XP
// enrichment against the REAL /data/monsters.json bytes BY NAME (#1086/#1094/#977 — disk
// bytes via the exact transport, #1010).
// Generation internals (currency, CR tiers, RNG entries) are owned by
// lootSuggestions.test.js; pure helpers by lootGenerator.test.js ALONE (#1163 deleted its
// lootGenerator-private twin as redundant); the Clear-Combat gate/refusals/award by
// autoRewardService.test.js (#1161 family map — cited here, never re-driven).
// Determinism: every full-result pin uses CR ≤ 1.5 survivors ⇒ tier 'none' consumes no
// RNG, so the exact 'No loot' sentinel is stable; XP pins are RNG-free BY NAME literals
// (disk drift fails loudly). No wall-clock, game state is gesture-derived (#app MANDATORY).
//
// 2026-12-11 trim (fewest tests, same behavioral coverage) — filter table 6 rows → 4,
// legs subsumed by stronger pins in this file:
//   'non-summoned targetEffects never exclude' — the flagship's inert 'slowed' goblin is
//     inside its exact 250 XP pin: if the effect==='summoned' check ever breaks, that
//     goblin is wrongly excluded and the flagship fails.
//   'empty characters roster'                  — same `characters || []` guard leg as the
//     undefined-characters row; identical observable outcome (nobody counts as summoner).
// Defeated-only test: weak `toBeGreaterThan(0)` slain leg folded into the mixed board as
// an EXACT pin (negative-HP boundary leg), and the alive board gained the two unknown-HP
// fallback legs (`?? maxHp`, `?? 1`) the death-model contract documents.
import realMonsters from '../../../public/data/monsters.json';

const REAL_BYTES = JSON.stringify(realMonsters);

const store = vi.hoisted(() => ({}));
vi.mock('../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn((who, key) => store[`${who}::${key}`] ?? null),
}));

import { generateLootFromCombatSummary, resolveLootCandidates } from './lootGenerator.js';
import { getRuntimeValue } from '../../hooks/runtime/useRuntimeState.js';
import { clearDataCache } from '../ui/dataLoader.js';

const CN = 'test-campaign';
// Loot candidates are DEFEATED monsters (currentHp <= 0) — generateLootFromCombatSummary
// now mirrors the board's death model, so a creature with no HP reads as alive and is
// skipped. These fixtures represent slain monsters, hence currentHp: 0.
const npc = (name, monsterIndex) => ({ name, type: 'npc', currentHp: 0, ...(monsterIndex ? { monsterIndex } : {}) });
const te = (target, source, effect = 'summoned') => ({ target, source, effect });

beforeEach(() => {
  clearDataCache(); // #180: force the dataLoader fetch transport to actually run
  // URL-router transport: the bridge loads the REAL monsters.json bytes BY NAME;
  // magic-items/equipment are lootSuggestions' lane — stubbed empty, never asserted.
  global.fetch = vi.fn(async (url) => new Response(
    url === '/data/monsters.json' ? REAL_BYTES : '[]',
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  ));
});

afterEach(() => {
  Object.keys(store).forEach((k) => delete store[k]);
  vi.clearAllMocks(); // scrub calls only; getRuntimeValue factory impl survives (#1007/#1161)
});

describe('generateLootFromCombatSummary — combat roster → loot bridge', () => {
  it('null/missing roster: empty contract, zero transport, zero runtime reads (#1026 census)', async () => {
    for (const roster of [null, undefined, {}, { creatures: null }]) {
      expect(await generateLootFromCombatSummary(roster, [], CN))
        .toEqual({ lootEntries: [], totalEncounterXp: 0 });
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(getRuntimeValue).not.toHaveBeenCalled();
  });

  it('flagship tripwire #1099: summon filter, qty aggregation, real monsters.json pricing', async () => {
    store['campaign::targetEffects'] = [
      te('Goblin 1', 'Druid'),          // party summon -> excluded
      te('Wolf 1', 'Druid'),            // same caster, second summon -> excluded
      te('Orc 1', 'GM'),                // GM summon -> kept
      te('Skeleton 1', 'Zephyrus'),     // non-party source -> kept
      te('Goblin 2', 'Druid', 'slowed'), // non-summoned effect is inert
    ];
    const roster = {
      creatures: [
        npc('Goblin 1', 'goblin'),
        npc('Wolf 1', 'wolf'),
        npc('Orc 1', 'orc'),
        npc('Skeleton 1', 'skeleton'),
        npc('Goblin 2', 'goblin'),      // plain duplicates -> qty aggregation
        npc('Goblin 3', 'goblin'),
        npc('Custom', undefined),       // no monsterIndex: survives filter, priced 0 XP
      ],
    };

    const result = await generateLootFromCombatSummary(roster, [{ name: 'Druid' }], CN);

    // BY NAME vs real monsters.json disk bytes: goblin 50 XP ×2 + orc 100 + skeleton 50 = 250
    // (excluded: wolf 50, summon-only goblin). All kept CRs ≤ 1.5 ⇒ tier 'none' ⇒
    // exact sentinel, no RNG consumed — full result contract pinned.
    expect(result).toEqual({ lootEntries: ['No loot for these monsters'], totalEncounterXp: 250 });
    expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects'); // #932 tuple
    expect(fetch).toHaveBeenCalledWith('/data/monsters.json'); // #1010 transport exact-if-fetch
  });

  it('DEFEATED-only death model: living and HP-less monsters contribute nothing; slain (0 or negative HP) pays exactly', async () => {
    // The "Generate loot from defeated monsters in combat" contract: an unharmed
    // monster on the board must not arm the award lane. Live repro 2026-10-29:
    // a Goblin at 7/7 HP generated `Encounter XP: 50 total · 4 per character`
    // identical to its KO-ed state — alive vs dead was unobservable to the generator.
    // Unknown HP reads as ALIVE (death-model contract in lootGenerator.js): both
    // fallback legs (`?? maxHp`, `?? 1`) must stay out of the bill too.
    const aliveRoster = {
      creatures: [
        { name: 'Goblin', type: 'npc', monsterIndex: 'goblin', currentHp: 7, maxHp: 7 },
        { name: 'Bandit', type: 'npc', monsterIndex: 'bandit', currentHp: 1 },
        { name: 'Shade', type: 'npc', monsterIndex: 'goblin', maxHp: 7 },   // no currentHp -> ?? maxHp
        { name: 'Wraith', type: 'npc', monsterIndex: 'goblin' },            // no HP fields -> ?? 1
      ],
    };
    expect(await generateLootFromCombatSummary(aliveRoster, [{ name: 'Druid' }], CN))
      .toEqual({ lootEntries: [], totalEncounterXp: 0 });

    // Mixed board: only the fallen contribute — goblin alive (7 HP) excluded;
    // bandit at exactly 0 (the board's death threshold) and orc at -3 (negative) pay.
    // All kept CRs ≤ 0.5 ⇒ tier 'none' ⇒ sentinel, no RNG — exact contract pinned.
    const mixedRoster = {
      creatures: [
        { name: 'Goblin', type: 'npc', monsterIndex: 'goblin', currentHp: 7, maxHp: 7 },
        { name: 'Bandit', type: 'npc', monsterIndex: 'bandit', currentHp: 0, maxHp: 11 },
        { name: 'Orc', type: 'npc', monsterIndex: 'orc', currentHp: -3 },
      ],
    };
    const xpOf = (index) => realMonsters.find(m => m.index === index).xp;
    expect(await generateLootFromCombatSummary(mixedRoster, [{ name: 'Druid' }], CN))
      .toEqual({ lootEntries: ['No loot for these monsters'], totalEncounterXp: xpOf('bandit') + xpOf('orc') });
  });

  it.each([
    ['non-npc summoned by a party member bypasses the filter — real fire elemental', [{ name: 'Fire Elemental', type: 'elemental', monsterIndex: 'fire-elemental', currentHp: 0 }], [te('Fire Elemental', 'Druid')], [{ name: 'Druid' }], 1800],
    ['characters undefined: nobody counts as a summoner', [npc('Goblin 1', 'goblin')], [te('Goblin 1', 'Druid')], undefined, 50],
    ['no targetEffects in store: nothing is excluded', [npc('Goblin 1', 'goblin')], null, [{ name: 'Druid' }], 50],
    ['index missing from registry pays 0 XP (#945 honest miss)', [npc('Unknown', 'nonexistent')], null, [], 0],
  ])('%# — %s', async (_title, creatures, effects, characters, xp) => {
    if (effects) store['campaign::targetEffects'] = effects;
    const result = await generateLootFromCombatSummary({ creatures }, characters, CN);
    expect(result.totalEncounterXp).toBe(xp);
  });
});

// The census half of the bridge lane (improve 2026-12-30): resolveLootCandidates
// is the SINGLE owner of "who can drop loot" — generateLootFromCombatSummary
// delegates to it (the pins above stay valid through the delegation), and the
// tracker's Generate Loot button reads it to raise its honest-refusal popups
// BEFORE any roll. This lane owns the census shape + the loot-threshold flag;
// the popup rendering is InitiativeLoot.notice.test.jsx and the handler's
// refusal wiring is useLootHandlers.test.jsx.
describe('resolveLootCandidates — the Generate Loot census', () => {
  it('null/missing roster: empty census, zero transport, zero runtime reads', async () => {
    for (const roster of [null, undefined, {}, { creatures: null }]) {
      expect(await resolveLootCandidates(roster, [])).toEqual({ candidates: [], allBelowLootThreshold: false });
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(getRuntimeValue).not.toHaveBeenCalled();
  });

  it('defeated monsters aggregate into enriched candidates against the REAL monsters.json bytes', async () => {
    const roster = {
      creatures: [
        { name: 'Goblin 1', type: 'npc', monsterIndex: 'goblin', currentHp: 0 },
        { name: 'Goblin 2', type: 'npc', monsterIndex: 'goblin', currentHp: -1 },
        { name: 'Ogre', type: 'npc', monsterIndex: 'ogre', currentHp: 0 },
        { name: 'Bandit', type: 'npc', monsterIndex: 'bandit', currentHp: 7, maxHp: 11 }, // alive — out
        { name: 'Custom', type: 'npc', currentHp: 0 },                                    // no index — out
        { name: 'Alice', type: 'player', currentHp: 0 },                                  // no index — out
      ],
    };

    const { candidates, allBelowLootThreshold } = await resolveLootCandidates(roster, []);

    const byName = Object.fromEntries(candidates.map(c => [c.name, c]));
    expect(candidates).toHaveLength(2);
    expect(byName['Goblin 1']).toEqual({ name: 'Goblin 1', qty: 2, xp: 50, challenge_rating: '0.25' });
    expect(byName.Ogre).toEqual({ name: 'Ogre', qty: 1, xp: 450, challenge_rating: '2' });
    // One CR > 1.5 candidate present ⇒ the whole board is NOT below threshold.
    expect(allBelowLootThreshold).toBe(false);
  });

  it('allBelowLootThreshold is true ONLY when every candidate sits in the treasure tier none (CR ≤ 1.5)', async () => {
    const lowBoard = {
      creatures: [
        { name: 'Goblin', type: 'npc', monsterIndex: 'goblin', currentHp: 0 },
        { name: 'Orc', type: 'npc', monsterIndex: 'orc', currentHp: 0 },
      ],
    };
    expect((await resolveLootCandidates(lowBoard, [])).allBelowLootThreshold).toBe(true);

    // One CR 2 Ogre among the fallen flips the flag — the roll will proceed.
    const mixedBoard = {
      creatures: [...lowBoard.creatures, { name: 'Ogre', type: 'npc', monsterIndex: 'ogre', currentHp: 0 }],
    };
    expect((await resolveLootCandidates(mixedBoard, [])).allBelowLootThreshold).toBe(false);

    // An index missing from the registry prices 0 XP / no CR — crToNumber's
    // 0.25 default lands it in tier 'none' (honest miss, same leg as #945).
    const ghostBoard = {
      creatures: [{ name: 'Unknown', type: 'npc', monsterIndex: 'nonexistent', currentHp: 0 }],
    };
    const ghost = await resolveLootCandidates(ghostBoard, []);
    expect(ghost.candidates).toEqual([{ name: 'Unknown', qty: 1, xp: 0, challenge_rating: undefined }]);
    expect(ghost.allBelowLootThreshold).toBe(true);
  });

  it('an empty census is never "below threshold" — the popup lane distinguishes no-monsters from too-weak', async () => {
    const noFallen = {
      creatures: [{ name: 'Goblin', type: 'npc', monsterIndex: 'goblin', currentHp: 7, maxHp: 7 }],
    };
    expect(await resolveLootCandidates(noFallen, [])).toEqual({ candidates: [], allBelowLootThreshold: false });
  });
});
