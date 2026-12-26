// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-25
// blockChecks.js module-direct lane (BASE): every blocking gate pinned individually.
// OWNERSHIP (verbatim, #1465): 'beast-spells lane owns: CLA-404 4-quadrant table,
// Shape-Shift fallback, passthrough quadrant; blockChecks is the single bypass site;
// :396 covers no-blocking-buff face' — that :396 face is kept here (B1 below).
// Hub .execute REAL-chain gate ORDER + refusal passthrough = #1454 lane
// (execution/index.js, gate order buff→globe→barriers); not re-grown here.
// Detector internals (COSTLY_OR_CONSUMED_MATERIAL_RE, registry rows) = #1450 lane;
// consumed here only via the unmocked REAL materialComponents on the caller path.
//
// GATE ENUMERATION (blockChecks.js, all exports):
//   checkBlockedBySpellcastingBuff(spell, playerStats, campaignName)
//     gate: buffs.find(b=>b.blocksSpellcasting) + the WW2 reverting leg
//       (isWindWalkReverting — direction-blind phase check; the mid-transformation
//       refusal names the ACTUAL direction in its why clause per fix#496;
//       blockChecks.js :52-70)      disk owner: classes.json
//       (Wild Shape, effect 'shape_shift' → sibling lane) and classes.json
//       (Rage: no auto.effect → combat/combatStanceHandler.js:310 effect||'stance'
//       → buff effect 'stance' → refusalType 'stance_refused' — pinned here, B2).
//       non-blocking store → null, silent (B1). Beast bypass + material-specific
//       refusal = sibling #1465. Ruleset stance: module NEVER reads `rules`
//       (#1465 note, re-verified) — Rage row is 5e-only disk today; 2024 classes
//       carry no blocksSpellcasting row → no split needed at this seam.
//   checkGlobeOfInvulnerability(spell, targetName, playerStats, campaignName)
//     gates: targetName truthy (before ANY store read); store || [] + Array.isArray;
//     globe te on target; attacker inside → allow; THEN disk threshold read
//     #1466: maxBlockedSpellLevel via loadSpells(playerStats.rules) (disk owners
//     public/data/spells.json + public/data/2024/spells.json, both 5); missing key →
//     console.error('[blockChecks:globe-threshold-drift]') + exported fallback (D-suite).
//     te disk owner: targetEffectDefinitions.js 'globe_barrier' (fields:['source']);
//     row bytes mirror globeOfInvulnerabilityHandler.js:74-79
//     {target, effect, source, duration:'globe_duration'}.
//   checkForcecageBlocked(spell, targetName, playerStats, campaignName)
//     gates: !targetName early return (zero handler calls); then SHORT-CIRCUIT
//     chain Forcecage→Maze→Banishment→Imprisonment (first blocker owns the single
//     popup+log; later barriers never consulted). Side-detection internals are
//     each handler's own lane (handler tests, cf. imprisonmentHandler.helpers
//     .test.js); this lane mocks the four and pins wiring: tuple
//     (caster, target, campaign), branch message bytes, chain order, log-once.
//   beastSpellsAllowsCast — DEMOTED module-local fix#300 (#1465 external-dead
//     census; sibling lane's report closed the loop): whole-repo grep confirmed zero
//     live external importers (internal caller blockChecks.js stays LIVE), and the
//     direct-import truth table in blockChecks.beast-spells.test.js was retargeted
//     onto the public seam in the same pass (fix#82 coordinated). Zero rows here
//     (no re-grow); the symbol is not on the export surface.
//
// MOCK COMPLETENESS vs blockChecks.js imports, line-by-line: useRuntimeState
// (getRuntimeValue+setRuntimeValue — set needed by REAL materialComponents),
// logService.addEntry, dataLoader.loadSpells (#1466 disk threshold read — stubbed
// disk-faithfully with the real Globe row bytes), forcecage/maze/banishment/
// imprisonment handlers, windWalkService + refusalLog (WW2 seals — the reverting-
// face refusal bytes are owned by blockChecks.wind-walk.test.js; without the seal
// the REAL windWalkService graph loads into this sealed lane), buffService.js
// canonical getActiveBuffs (fix#301: static import — ./spellResolution.js barrel
// retired with this last consumer, fix#82).
// REAL always:
// blockChecks.js itself and
// ../../materialComponents.js (spellHasCostlyOrConsumedMaterial is pure
// regex+registry; its fetch on :117 sits in consumeMaterial — never traversed
// here, so no URL-aware stub needed).
//
// QUIRK CENSUS: no clock reads anywhere (blocking instantaneous; NO-CLOCK policy
// respected; Date.now only as log metadata, #1367 family); no HP-key traversal
// (grep currentHp/hp empty — N/A); :0-swallow: none — every refusal logs
// (CLA-391 'never silent' honored, log bytes pinned); silent-null guards:
// spell.level/baseLevel ?? default-1 (pinned via message byte) and null-store
// || [] (#1441 family, documented-silent-allow sanctioned); golden unguarded
// path: addEntry rejection must NOT turn the gate into a throw — .catch +
// console.error('[blockChecks:log-error]') pinned once (G1 tail); the
// identical .catch exists at 5 sites (globe + 4 barrier branches — inline-dup
// chokepoint declared, mirror bytes, one non-throw row suffices); simplifiable
// dup: globeEffects filter scans the same array as globeEffect find with an
// overlapping predicate (report-only); store key is the literal 'campaign' —
// campaignName param never reaches getRuntimeValue (tuple pinned, quirk-by-design).
// Case-gate trails: none — disk keys compared lowercase-canonical
// ('globe_barrier','shape_shift'); refusalType is the only case transform
// (:75, 'stance' → 'stance_refused' pinned byte in B2).
//
// PRESERVED-CITED-BY (semantics kept; line numbers shift old→new):
//   spellCastService.special.test.js cites blockChecks.test.js
//     (checkForcecageBlocked unit rows) → F-suite below.
//   globeOfInvulnerabilityService.test.js cites this file for inbound-spell
//     block semantics → G-suite below.
//   spellCastService.execute.test.js cites 'block gates payload/log bytes'
//     → toStrictEqual full-object rows below.
//   imprisonmentHandler.helpers.test.js expects blockChecks consumer to MOCK
//     isImprisonmentBlocked → kept mocked.
//   #1465 cites old 'no-blocking-buff face' → kept as B1.
//
// PRUNED 2026-12-12 (improve-and-trim pass) — facts this file used to re-pin,
// owned elsewhere (or non-observable) with equal-or-stronger bytes:
//  • G2 above-threshold arm (lv6 passes at default disk 5; disk-consult counts;
//    '5e' routing) — the pass-and-do-not-log behavior is D1's face (stronger:
//    proves the engine OBEYS a mutated disk, not a hardcoded 5), and '5e'/'2024'
//    routing is pinned by cantrip-lane :428 ('5e', real gate) + D1 ('2024').
//    The consult-then-compare call-count pin was an execution-order detail with
//    no observable difference (a level-6 cast returns null whether or not the
//    disk was read first). G2 keeps its unique face: the untargeted guard.
//  • F3 invocationCallOrder + per-handler tuple assertions — F2's short-circuit
//    iterations already pin the FULL chain order (iteration i proves barrier i
//    owns the popup and every later barrier is never consulted, for all four
//    positions) and the (caster, target, campaign) tuple. F3 keeps its unique
//    face: none-block → null + zero log + all four consulted once (kills the
//    'chain stops at first false' mutant).
//  • B2's full production Rage buff row trimmed to the three keys this gate
//    reads (name/effect/blocksSpellcasting); production row shape is owned by
//    the write-site lanes (windWalkHandler/windWalkService cast stamps).
//  • G4+G5 consolidated into one allow-arms row (same observable contract:
//    null + zero log + disk never consulted).
//
// CONSOLIDATED 2026-12-25 (improve-and-trim pass) — same precedent as G4+G5:
//  • G2 (untargeted guard) + G3 (missing/falsy/non-array store) merged into one
//    no-data allow-face row — same observable contract (null + zero log); every
//    assertion preserved verbatim (zero-read guard face + literal-key store face).
//    Re-verified this pass: refusalType's `.replace(/\s+/g,'_')` leg is
//    unreachable from production data (every blocksSpellcasting buff ships a
//    snake_case effect: shape_shift/stance/wind_walk) — deliberately NOT pinned.
//
// KILL MATRIX (per surviving test):
//   B1: blockingBuff-always-truthy; getActiveBuffs-arg-swap; silent-refusal.
//   B2: refusalType-not-lowercased/not-underscored/not-derived-from-effect;
//       blockName fallback-order swap (effect before name); automationDetail
//       leaking 'material_component'; creatureName/characterName swap; popup bytes.
//   G1: threshold-<-mutant (lv5 boundary row must block); level interpolation in
//       both messages; || instead of ?? (Fire Bolt lv0 row); baseLevel fallback;
//       default-1 (trimmed ref); log creatureName=globe-source-not-attacker;
//       addEntry-reject-throw mutant + console-error tag (tail).
//   G2+G3 (consolidated): untargeted-guard dropped (would read store/disk);
//       Array.isArray dropped (object store crashes filter); || [] dropped;
//       store-key tuple ('campaign','targetEffects') vs param mutant.
//   G4: target-key dropped from find (other target's globe would block);
//       effect-key dropped (foresight row would block); attacker-protected
//       some() dropped (block-both mutant).
//   D1: disk-threshold-ignore mutant (disk=2 must let lv5 through); off-by-one
//       at mutated threshold (lv2 blocks); ruleset routing to '2024'.
//   D2: drift console-error tag + exported fallback 5 when the disk row lacks
//       the key (lv5 blocks, lv6 passes).
//   D3: DISK PARITY contract pins both real disk files' automation.maxBlockedSpellLevel
//       to the export + description law text (fix#81 mirror-parity-contract:
//       disk edits move the engine, drift alarms).
//   F1: !targetName dropped (handlers consulted on null/'' target).
//   F2: branch name/description bytes; chain order + short-circuit (later
//       stubs TRUE — consulting them is the bug); run-all-adopt-last mutant
//       (addEntry toHaveBeenCalledTimes(1)); handler arg-tuple order.
//   F3: chain-incomplete mutant (all four consulted once; none-block null; zero log).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('../../../../../hooks/runtime/useRuntimeState.js', () => ({
  getRuntimeValue: vi.fn(),
  setRuntimeValue: vi.fn(),
}));

vi.mock('../../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

// #1466: stubbed with the REAL Globe row bytes from public/data/spells.json
// (and 2024/spells.json — identical automation block); the D-suite mutates the
// threshold to prove the engine obeys it and pins both disk files against the
// exported fallback.
vi.mock('../../../../ui/dataLoader.js', () => ({
  loadSpells: vi.fn(),
}));

vi.mock('../../../../automation/handlers/spells/forcecageHandler.js', () => ({
  isForcecageBlocked: vi.fn(() => false),
  gateForcecageTeleportAttempt: vi.fn(async () => null),
}));

vi.mock('../../../../automation/handlers/spells/mazeHandler.js', () => ({
  isMazeBlocked: vi.fn(() => false),
}));

vi.mock('../../../../automation/handlers/spells/banishmentHandler.js', () => ({
  isBanishmentBlocked: vi.fn(() => false),
}));

vi.mock('../../../../automation/handlers/spells/imprisonmentHandler.js', () => ({
  isImprisonmentBlocked: vi.fn(() => false),
}));

// LANE WW2 (owner dispatch 2026-11-30): blockChecks' new wind-walk imports
// are SEALED here (mock-completeness discipline of this lane's header) — the
// reverting/gaseous refusal bytes are owned by blockChecks.wind-walk.test.js;
// without the seal the REAL windWalkService graph (combatData → engine hub)
// loads into this sealed lane.
vi.mock('../../../../automation/handlers/spells/windWalkService.js', () => ({
  isWindWalkReverting: vi.fn(() => false),
}));
vi.mock('../../../../automation/common/refusalLog.js', () => ({
  logFeatureRefusal: vi.fn(),
  featureSlug: vi.fn((name) => String(name || 'action')),
}));

vi.mock('../../../../combat/buffs/buffService.js', () => ({
  getActiveBuffs: vi.fn(() => []),
}));

const { getRuntimeValue } = await import('../../../../../hooks/runtime/useRuntimeState.js');
const { addEntry } = await import('../../../../ui/logService.js');
const { loadSpells } = await import('../../../../ui/dataLoader.js');
const { getActiveBuffs } = await import('../../../../combat/buffs/buffService.js');
const { isForcecageBlocked } = await import('../../../../automation/handlers/spells/forcecageHandler.js');
const { isMazeBlocked } = await import('../../../../automation/handlers/spells/mazeHandler.js');
const { isBanishmentBlocked } = await import('../../../../automation/handlers/spells/banishmentHandler.js');
const { isImprisonmentBlocked } = await import('../../../../automation/handlers/spells/imprisonmentHandler.js');
const { checkBlockedBySpellcastingBuff, checkGlobeOfInvulnerability, checkForcecageBlocked, GLOBE_MAX_BLOCKED_SPELL_LEVEL_FALLBACK } = await import('./blockChecks.js');

// Disk-faithful spell refs (levels verified against public/data/spells.json):
// Fire Bolt 0, Fireball 3, Cone of Cold 5, Disintegrate 6.
const FIRE_BOLT = { name: 'Fire Bolt', level: 0, components: ['V', 'S'], material: null };
const FIREBALL = { name: 'Fireball', level: 3, components: ['V', 'S', 'M'], material: 'A tiny ball of bat guano and sulfur.' };
const CONE_OF_COLD = { name: 'Cone of Cold', level: 5, components: ['V', 'S', 'M'], material: 'A small crystal or glass cone.' };
const DISINTEGRATE = { name: 'Disintegrate', level: 6, components: ['V', 'S', 'M'], material: 'A lodestone and a pinch of dust.' };

// Globe te rows mirror globeOfInvulnerabilityHandler.js:74-79 bytes exactly.
function globeTe(target, source) {
  return { target, effect: 'globe_barrier', source, duration: 'globe_duration' };
}

// Disk-faithful Globe automation (verified bytes from both catalogs); the
// D-suite pins the REAL files, so this fixture is the runtime-read stub.
const GLOBE_DISK_ROW = {
  name: 'Globe of Invulnerability',
  level: 6,
  automation: { type: 'globe_of_invulnerability', duration: 'Concentration, up to 1 minute', auraRange: 10, maxBlockedSpellLevel: 5 },
};

const WIZARD = { name: 'TestWizard' };

beforeEach(() => {
  vi.clearAllMocks();
  getRuntimeValue.mockReturnValue([]);
  addEntry.mockResolvedValue(undefined);
  loadSpells.mockResolvedValue([GLOBE_DISK_ROW]);
  getActiveBuffs.mockReturnValue([]);
  isForcecageBlocked.mockReturnValue(false);
  isMazeBlocked.mockReturnValue(false);
  isBanishmentBlocked.mockReturnValue(false);
  isImprisonmentBlocked.mockReturnValue(false);
});

/* ------------------------------------------------------------------ */
/*  checkGlobeOfInvulnerability — inbound-spell block (G1-G4)         */
/* ------------------------------------------------------------------ */

describe('checkGlobeOfInvulnerability', () => {
  it('blocks spells of level 5 or lower cast at a globed target from outside — ??/baseLevel/default-1 level resolution pinned in message bytes, exact popup object, full log key set attributed to the globe source, and a rejecting addEntry still yields the refusal (golden non-throw)', async () => {
    getRuntimeValue.mockReturnValue([globeTe('Goblin', 'Mage')]);
    const rows = [
      // ?? not ||: level 0 stays 0 and blocks (cantrips included, per Globe text).
      { spell: FIRE_BOLT, level: 0 },
      { spell: FIREBALL, level: 3 },
      { spell: { name: 'Fireball', level: undefined, baseLevel: 3 }, level: 3 },
      // Trimmed ref, no level/baseLevel → documented default 1 in message byte.
      { spell: { name: 'Fireball' }, level: 1 },
      // Boundary (kills threshold `<5` mutant).
      { spell: CONE_OF_COLD, level: 5 },
    ];
    for (const { spell, level } of rows) {
      vi.clearAllMocks();
      const result = await checkGlobeOfInvulnerability(spell, 'Goblin', WIZARD, 'test-campaign');
      expect(result).toStrictEqual({
        automationPopup: {
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: 'Globe of Invulnerability',
            description: `${spell.name} (level ${level}) is blocked by Globe of Invulnerability protecting Goblin.`,
          },
        },
      });
      expect(addEntry).toHaveBeenCalledTimes(1);
      const [campaign, entry] = addEntry.mock.calls[0];
      expect(campaign).toBe('test-campaign');
      const { timestamp, ...rest } = entry;
      expect(typeof timestamp).toBe('number');
      expect(rest).toStrictEqual({
        type: 'automation',
        // Quirk pinned: log creatureName is the globe's SOURCE, not the attacker.
        creatureName: 'Mage',
        name: 'Globe of Invulnerability',
        description: `${spell.name} (level ${level}) from TestWizard blocked — target is protected by Globe of Invulnerability.`,
      });
    }

    // Golden non-throw tail: the identical addEntry rejection must NOT turn the
    // gate into a throw — refusal popup still returned + tagged console.error.
    vi.clearAllMocks();
    const logError = new Error('log down');
    addEntry.mockRejectedValue(logError);
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await checkGlobeOfInvulnerability(CONE_OF_COLD, 'Goblin', WIZARD, 'test-campaign');
    expect(result).toStrictEqual({
      automationPopup: {
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Globe of Invulnerability',
          description: 'Cone of Cold (level 5) is blocked by Globe of Invulnerability protecting Goblin.',
        },
      },
    });
    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(consoleSpy.mock.calls[0][0]).toBe('[blockChecks:log-error]');
    expect(consoleSpy.mock.calls[0][1]).toBe(logError);
    consoleSpy.mockRestore();
  });

  it('no-data allow faces: untargeted casts (null or empty target) return null before ANY store or disk read, while missing/falsy/non-array stores are read via the literal (campaign, targetEffects) key pair and degrade to allow — never block, never log (guard precedes the store read; || [] and Array.isArray guards)', async () => {
    // Guard face: !targetName short-circuits before campaignTargetEffects and
    // the threshold lookup — an untargeted cast reads nothing.
    getRuntimeValue.mockReturnValue([globeTe('Goblin', 'Mage')]);
    expect(await checkGlobeOfInvulnerability(FIREBALL, null, WIZARD, 'test-campaign')).toBeNull();
    expect(await checkGlobeOfInvulnerability(FIREBALL, '', WIZARD, 'test-campaign')).toBeNull();
    expect(getRuntimeValue).not.toHaveBeenCalled();
    expect(loadSpells).not.toHaveBeenCalled();
    // Store face: every non-array store degrades to [] via the literal key pair.
    for (const store of [null, undefined, 0, {}, 'nope']) {
      vi.clearAllMocks();
      getRuntimeValue.mockReturnValue(store);
      expect(await checkGlobeOfInvulnerability(FIREBALL, 'Goblin', WIZARD, 'test-campaign')).toBeNull();
      expect(getRuntimeValue).toHaveBeenCalledWith('campaign', 'targetEffects');
    }
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('allow arms never block, never log, and never consult the disk threshold — the globe protects someone else, the on-target row is a different effect, or the attacker stands inside any globe', async () => {
    // Wrong target + wrong effect on the target: find must match BOTH keys
    // (kills target-key/effect-key drops from the find predicate).
    getRuntimeValue.mockReturnValue([
      globeTe('Orc', 'Mage'),
      { target: 'Goblin', effect: 'foresight', source: 'Mage', duration: 'concentration' },
    ]);
    expect(await checkGlobeOfInvulnerability(FIREBALL, 'Goblin', WIZARD, 'test-campaign')).toBeNull();
    // Attacker inside a globe protecting the same target: the some() attacker
    // gate lets the cast through (kills the block-both mutant).
    getRuntimeValue.mockReturnValue([globeTe('Goblin', 'Mage'), globeTe('TestWizard', 'OtherMage')]);
    expect(await checkGlobeOfInvulnerability(FIREBALL, 'Goblin', WIZARD, 'test-campaign')).toBeNull();
    expect(addEntry).not.toHaveBeenCalled();
    expect(loadSpells).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/*  #1466 disk-driven threshold + mirror-parity contract (D-suite)    */
/* ------------------------------------------------------------------ */

describe('checkGlobeOfInvulnerability — #1466 disk-driven threshold', () => {
  it('obeys a MUTATED disk threshold: automation.maxBlockedSpellLevel 2 lets Cone of Cold lv5 THROUGH (pre-fix hardcoded <=5 blocked — disk edits did nothing) and still blocks AT the mutated threshold', async () => {
    getRuntimeValue.mockReturnValue([globeTe('Goblin', 'Mage')]);
    loadSpells.mockResolvedValue([{ ...GLOBE_DISK_ROW, automation: { ...GLOBE_DISK_ROW.automation, maxBlockedSpellLevel: 2 } }]);
    expect(await checkGlobeOfInvulnerability(CONE_OF_COLD, 'Goblin', WIZARD, 'test-campaign')).toBeNull();
    expect(addEntry).not.toHaveBeenCalled();
    // boundary AT the mutated threshold still blocks (kills `<2` mutant).
    const result = await checkGlobeOfInvulnerability({ name: 'Web', level: 2 }, 'Goblin', WIZARD, 'test-campaign');
    expect(result).toStrictEqual({
      automationPopup: {
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Globe of Invulnerability',
          description: 'Web (level 2) is blocked by Globe of Invulnerability protecting Goblin.',
        },
      },
    });
    // ruleset routing: 2024 caster reads the 2024 catalog (both pinned equal by parity).
    await checkGlobeOfInvulnerability({ name: 'Web', level: 2 }, 'Goblin', { name: 'TestWizard', rules: '2024' }, 'test-campaign');
    expect(loadSpells).toHaveBeenLastCalledWith('2024');
  });

  it('drift alarm: disk row WITHOUT automation.maxBlockedSpellLevel logs [blockChecks:globe-threshold-drift] once and gates at the exported RAW fallback 5', async () => {
    getRuntimeValue.mockReturnValue([globeTe('Goblin', 'Mage')]);
    loadSpells.mockResolvedValue([{ name: 'Globe of Invulnerability', level: 6 }]);
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const result = await checkGlobeOfInvulnerability(CONE_OF_COLD, 'Goblin', WIZARD, 'test-campaign');
    expect(consoleSpy).toHaveBeenCalledTimes(1);
    expect(consoleSpy).toHaveBeenCalledWith(expect.stringContaining('[blockChecks:globe-threshold-drift]'));
    expect(result?.automationPopup?.payload?.description).toContain('blocked by Globe of Invulnerability protecting Goblin');
    expect(await checkGlobeOfInvulnerability(DISINTEGRATE, 'Goblin', WIZARD, 'test-campaign')).toBeNull();
    consoleSpy.mockRestore();
  });

  it('DISK PARITY CONTRACT (fix#81 mirror-parity-contract): REAL bytes of both ruleset catalogs pin the Globe automation threshold to the exported fallback — an untested disk edit away from the fallback turns this row RED', async () => {
    const spells5eDisk = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/spells.json'), 'utf8'));
    const spells2024Disk = JSON.parse(readFileSync(resolve(process.cwd(), 'public/data/2024/spells.json'), 'utf8'));
    for (const [version, list] of [['5e', spells5eDisk], ['2024', spells2024Disk]]) {
      const row = list.find(s => s && s.name === 'Globe of Invulnerability');
      expect(row, `Globe row absent from ${version} spells.json`).toBeTruthy();
      expect(row.level).toBe(6);
      // Law-vs-number drift detector: description must still say the threshold level
      // (5e: "spell of 5th level or lower"; 2024: "spell of level 5 or lower").
      const text = row.description.join(' ');
      expect(text).toMatch(/(?:5th level|level 5) or lower/);
      expect(row.automation.maxBlockedSpellLevel, `disk drift alarm: ${version} spells.json`).toBe(GLOBE_MAX_BLOCKED_SPELL_LEVEL_FALLBACK);
    }
    expect(GLOBE_MAX_BLOCKED_SPELL_LEVEL_FALLBACK).toBe(5);
  });
});

/* ------------------------------------------------------------------ */
/*  checkForcecageBlocked — barrier chain (F1-F3)                     */
/* ------------------------------------------------------------------ */

describe('checkForcecageBlocked', () => {
  it('returns null for null/empty target WITHOUT consulting any barrier handler (all four stubbed TRUE to prove the guard precedes every call)', async () => {
    isForcecageBlocked.mockReturnValue(true);
    isMazeBlocked.mockReturnValue(true);
    isBanishmentBlocked.mockReturnValue(true);
    isImprisonmentBlocked.mockReturnValue(true);
    for (const target of [null, '']) {
      expect(await checkForcecageBlocked(FIREBALL, target, WIZARD, 'test-campaign')).toBeNull();
    }
    expect(isForcecageBlocked).not.toHaveBeenCalled();
    expect(isMazeBlocked).not.toHaveBeenCalled();
    expect(isBanishmentBlocked).not.toHaveBeenCalled();
    expect(isImprisonmentBlocked).not.toHaveBeenCalled();
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('each barrier in Forcecage→Maze→Banishment→Imprisonment order owns one exact popup and one full log entry, consults its handler with (caster, target, campaign), and short-circuits all later barriers even when they would also block', async () => {
    const barriers = [
      { stub: isForcecageBlocked, name: 'Forcecage', place: 'prison' },
      { stub: isMazeBlocked, name: 'Maze', place: 'demiplane' },
      { stub: isBanishmentBlocked, name: 'Banishment', place: 'demiplane' },
      { stub: isImprisonmentBlocked, name: 'Imprisonment', place: 'prison' },
    ];
    for (let i = 0; i < barriers.length; i++) {
      vi.clearAllMocks();
      // Earlier barriers clear, this barrier blocks, LATER barriers would block
      // too if consulted — consulting them at all is the bug.
      barriers.forEach((b, j) => b.stub.mockReturnValue(j >= i));
      const barrier = barriers[i];
      const result = await checkForcecageBlocked(FIREBALL, 'Goblin', WIZARD, 'test-campaign');
      expect(result).toStrictEqual({
        automationPopup: {
          type: 'popup',
          payload: {
            type: 'automation_info',
            name: barrier.name,
            description: `Fireball is blocked by ${barrier.name}. TestWizard and Goblin are on opposite sides of the ${barrier.place}, and no attack, spell, or effect can pass through it.`,
          },
        },
      });
      expect(barrier.stub).toHaveBeenCalledWith('TestWizard', 'Goblin', 'test-campaign');
      barriers.slice(i + 1).forEach((later) => expect(later.stub).not.toHaveBeenCalled());
      expect(addEntry).toHaveBeenCalledTimes(1);
      const [campaign, entry] = addEntry.mock.calls[0];
      expect(campaign).toBe('test-campaign');
      const { timestamp, ...rest } = entry;
      expect(typeof timestamp).toBe('number');
      expect(rest).toStrictEqual({
        type: 'automation',
        creatureName: 'TestWizard',
        name: barrier.name,
        description: `Fireball from TestWizard blocked by ${barrier.name} — TestWizard and Goblin are on opposite sides of the ${barrier.place}.`,
      });
    }
  });

  it('returns null after consulting all four barriers once each when none block, logging nothing', async () => {
    expect(await checkForcecageBlocked(FIREBALL, 'Goblin', WIZARD, 'test-campaign')).toBeNull();
    expect(isForcecageBlocked).toHaveBeenCalledTimes(1);
    expect(isMazeBlocked).toHaveBeenCalledTimes(1);
    expect(isBanishmentBlocked).toHaveBeenCalledTimes(1);
    expect(isImprisonmentBlocked).toHaveBeenCalledTimes(1);
    expect(addEntry).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/*  checkBlockedBySpellcastingBuff — CLA-391 base face (B1-B2)       */
/*  Wild Shape bytes + Beast Spells quadrants: sibling #1465 lane.   */
/* ------------------------------------------------------------------ */

describe('checkBlockedBySpellcastingBuff (CLA-391)', () => {
  it('returns null and logs nothing when no buff blocks spellcasting — empty store and buff row without the flag (queried by (playerName, campaign))', async () => {
    // Second row bytes mirror buffService.js (Innate Sorcery activeBuffs row).
    for (const buffs of [[], [{ name: 'Innate Sorcery', effect: 'innate_sorcery_active', duration: '1 minute' }]]) {
      vi.clearAllMocks();
      getActiveBuffs.mockReturnValue(buffs);
      expect(await checkBlockedBySpellcastingBuff(FIREBALL, WIZARD, 'test-campaign')).toBeNull();
      expect(getActiveBuffs).toHaveBeenCalledWith('TestWizard', 'test-campaign');
    }
    expect(addEntry).not.toHaveBeenCalled();
  });

  it('refuses a non-beast caster under Rage with stance_refused log bytes and exact generic popup — buff row from combatStanceHandler (effect falls back to "stance"), blockName from buff.name', async () => {
    // Disk chain: classes.json Barbarian Rage automation (no effect key,
    // blocksSpellcasting:true) → combat/combatStanceHandler.js:310 auto.effect||'stance'.
    // Only the three keys this gate reads are pinned here; the full production
    // buff row shape is owned by the write-site lanes.
    getActiveBuffs.mockReturnValue([{ name: 'Rage', effect: 'stance', blocksSpellcasting: true }]);
    const barbarian = { name: 'TestBarbarian' };

    const result = await checkBlockedBySpellcastingBuff(FIREBALL, barbarian, 'test-campaign');

    expect(result).toStrictEqual({
      automationPopup: {
        type: 'popup',
        payload: {
          type: 'automation_info',
          name: 'Rage',
          description: 'Fireball cannot be cast while TestBarbarian is under Rage — no Spellcasting is allowed.',
        },
      },
    });
    expect(addEntry).toHaveBeenCalledTimes(1);
    const [campaign, entry] = addEntry.mock.calls[0];
    expect(campaign).toBe('test-campaign');
    const { timestamp, ...rest } = entry;
    expect(typeof timestamp).toBe('number');
    expect(rest).toStrictEqual({
      type: 'automation',
      automationType: 'stance_refused',
      automationDetail: undefined,
      creatureName: 'TestBarbarian',
      characterName: 'TestBarbarian',
      name: 'Rage',
      description: 'Fireball blocked — TestBarbarian cannot cast spells while under Rage.',
    });
  });
});