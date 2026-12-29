// The maintenance marker below is owned exclusively by test-maintain — never edit, add, or remove it.
// @maintained-by-ai 2026-12-29 11:02:56
// blessHandler lane contract — Bless popup-builder (automation registry 'bless:' @ index.js:607).
// Live dispatch: spellCastService/execution/index.js:291 → triggerSpells.handleBless →
// blessService.triggerBlessSpell → executeHandler → handle(). Live side effects: one
// resolveMapPositions + one getCombatContext read + ONE campaign-level cast-event write
// (B4-6, 2026-12-20: the lastSpellCast stamp rides the proceeding face — the
// feature-action dispatch lane bypasses executeSpellCast's central stamp, so the
// handler stamps alongside; a blocked cast is not a cast, so every refusal face
// stamps NOTHING). The apply lane is blessService.applyBlessEffect — called DIRECTLY
// by useSimpleSpellHandlers.js:288, never through this handler (delegation pinned
// here; apply behaviour lives in blessService.test.js which mocks executeHandler,
// i.e. mocks this lane's entry point).
// VESTIGIAL OUTPUT FLAG (bane/beacon/enhanceAbility SP-039 precedent, tally x4:
// bane, beacon, multiTarget, bless): 'bless_target_selection' has ZERO renderer
// consumers (repo-wide grep: this handler + this test only), and triggerSpells.
// handleBless discards triggerBlessSpell's return value (triggerSpells.js:155-156) —
// the live picker is spellGates.gateBless (own lane, spellGates.js:273, registered
// :805). These exact-key pins preserve the dispatch contract should the popup lane
// be rewired; keep them full-payload toEqual, not toHaveProperty walks.
// bless/bane mirror seam (#1877): the popup-builder/guard legs below mirror
// baneHandler.test.js one-for-one, but the modules DIVERGED at B4-6 — bless carries
// the feature-action cast-event stamp (second describe below), baneHandler has ZERO
// state writes. Any shared popup/guard fix must land on the bane side too.
// maxTargets ladder honesty: max(3, 3 + (slotLevel - 1)) matches the RAW Bless text
// but the LIVE lane caps at a hardcoded 3 (gateBless.js:276; manifest SP-017:
// "upcast ladder structurally dead ... SP-011 fix wired gateBane only,
// spellGates.js:267 uses extractMaxTargets"). The slot-level test pins THIS module's
// dispatch contract only — if gateBless ever adopts extractMaxTargets, reconcile
// both lanes together.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../../rules/combat/damageUtils.js', () => ({
  getCombatContext: vi.fn(),
}));

vi.mock('../../../rules/combat/rangeValidation.js', () => ({
  rangeToFeet: vi.fn((r) => {
    if (typeof r === 'number') return r;
    if (!r || typeof r !== 'string') return null;
    const m = String(r).match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 30;
  }),
}));

vi.mock('../../common/targetResolver.js', () => ({
  resolveMapPositions: vi.fn(),
}));

// B4-6 cast-event stamp deps: the runtime writer + the SYNC cached board
// (the #789 round source — the stamp must never depend on the async
// getCombatContext fetcher).
vi.mock('../../../../hooks/runtime/useRuntimeState.js', () => ({
  setRuntimeValue: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../encounters/combatData.js', () => ({
  getCombatSummary: vi.fn(() => null),
}));

// Class C W13-A alignment (owner ruling 2026-12-29): the range-refusal leg
// is console-only — NO logFeatureRefusal row (developer data-hole guard;
// refusalLog law W13-A keeps developer-only data-hole guards console-only).
// The addEntry mock stays so the zero-row pin is a real falsifier.
vi.mock('../../../ui/logService.js', () => ({
  addEntry: vi.fn(() => Promise.resolve()),
}));

import { handle } from './blessHandler.js';
import { getCombatContext } from '../../../rules/combat/damageUtils.js';
import { getCombatSummary } from '../../../encounters/combatData.js';
import { rangeToFeet } from '../../../rules/combat/rangeValidation.js';
import { resolveMapPositions } from '../../common/targetResolver.js';
import { setRuntimeValue } from '../../../../hooks/runtime/useRuntimeState.js';
import { addEntry } from '../../../ui/logService.js';

const campaignName = 'TestCampaign';
const mapName = 'TestMap';

function makePlayerStats(overrides = {}) {
  // handle() consumes only playerStats.name (map-position seam).
  return { name: 'TestCaster', ...overrides };
}

function makeAction(overrides = {}) {
  // Merge-not-replace: automation overrides land INSIDE the { type: 'bless' } base.
  // The default spell carries Bless's disk-true level 1 + the disk-authored top-level
  // range '30 feet' (BOTH rulesets; disk rows carry NO automation block) — the
  // handler's slot guard refuses a slotless row and the #1115 range guard refuses
  // a rangeless row, so the neutral fixture must be honest on both legs.
  return {
    name: 'Bless',
    spell: { level: 1, range: '30 feet' },
    ...overrides,
    automation: { type: 'bless', ...overrides.automation },
  };
}

describe('blessHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }, { name: 'Orc' }] });
    resolveMapPositions.mockResolvedValue({});
  });

  it('returns the automation_info popup and stamps nothing when combat context is missing', async () => {
    getCombatContext.mockResolvedValue(null);

    const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Bless',
        description: 'No combat context found. Cannot apply Bless.',
      },
    });
    // A cast that cannot proceed is not a cast — the B4-6 stamp rides the
    // proceeding face only.
    expect(setRuntimeValue).not.toHaveBeenCalled();
  });

  it('returns the bless_target_selection popup with the exact full payload (disk row: no automation block)', async () => {
    // The disk Bless rows author top-level level + range and NO automation block —
    // the payload's automation leg defaults to {} (the `action.automation || {}`
    // branch); the passthrough branch is pinned by the automation test below.
    const result = await handle(
      { name: 'Bless', spell: { level: 1, range: '30 feet' } },
      makePlayerStats(),
      campaignName,
      mapName,
    );

    expect(getCombatContext).toHaveBeenCalledWith(campaignName);
    expect(result).toEqual({
      type: 'popup',
      payload: {
        type: 'bless_target_selection',
        name: 'Bless',
        creatureTargets: ['Goblin', 'Orc'],
        range: '30 feet',
        rangeFt: 30,
        maxTargets: 3,
        slotLevel: 1,
        attackerPos: null,
        automation: {},
      },
    });
  });

  it('pins the range chain automation > spell — and refuses a corrupt chain with neither leg (Class A #1115)', async () => {
    const automationResult = await handle(
      makeAction({ automation: { range: '60 feet' } }),
      makePlayerStats(),
      campaignName,
      mapName,
    );
    expect(automationResult.payload.range).toBe('60 feet');
    expect(automationResult.payload.rangeFt).toBe(60);

    const spellResult = await handle(
      makeAction({ spell: { range: '45 feet', level: 1 } }),
      makePlayerStats(),
      campaignName,
      mapName,
    );
    expect(spellResult.payload.range).toBe('45 feet');
    expect(spellResult.payload.rangeFt).toBe(45);

    // The retired `|| '30 feet'` fabrication tail is GONE: a chain with
    // neither leg refuses loudly (popup + console.error, zero writes, no
    // B4-6 stamp) — the row is the sole author (#1092 S16 lineage: a
    // book-true default is still a fabrication).
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    // Zero-write proof is for the CORRUPT leg: clear the two healthy legs'
    // stamps first, then prove the refusal stamps NOTHING (a blocked cast is
    // not a cast).
    setRuntimeValue.mockClear();
    const corruptResult = await handle(
      makeAction({ spell: { level: 1 } }),
      makePlayerStats(),
      campaignName,
      mapName,
    );
    expect(corruptResult).toEqual({
      type: 'popup',
      payload: {
        type: 'automation_info',
        name: 'Bless',
        description: "Bless refused: the range could not be resolved from the automation block or the spell row. Nothing spent.",
      },
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('blessHandler');
    // W13-A (refusalLog.js:7-8): a corrupt range chain is NOT a rules
    // refusal row — console-only, NO bless_refused row (owner ruling
    // 2026-12-29; the 'range_missing' machine token retired with the row).
    expect(addEntry).not.toHaveBeenCalled();
    // Zero writes: no B4-6 cast-event stamp (a blocked cast is not a cast).
    expect(setRuntimeValue).not.toHaveBeenCalled();
    errorSpy.mockRestore();

    // rangeToFeet seam is fed the two resolved strings, in order — never a
    // fabricated '30 feet'.
    expect(rangeToFeet.mock.calls.map((c) => c[0])).toEqual(['60 feet', '45 feet']);
  });

  it('pins the slot-level chain spellSlotLevel > spell.level, the max(3, …) floor, and refuses a slotless row (Class A #1072)', async () => {
    let result = await handle(makeAction({ spellSlotLevel: 3 }), makePlayerStats(), campaignName, mapName);
    expect(result.payload.slotLevel).toBe(3);
    expect(result.payload.maxTargets).toBe(5);

    result = await handle(makeAction({ spell: { level: 4, range: '30 feet' } }), makePlayerStats(), campaignName, mapName);
    expect(result.payload.slotLevel).toBe(4);
    expect(result.payload.maxTargets).toBe(6);

    // The Math.max(3, …) floor: a legal level 0 rides the guard but the
    // ladder never drops below 3 targets.
    result = await handle(makeAction({ spell: { level: 0, range: '30 feet' } }), makePlayerStats(), campaignName, mapName);
    expect(result.payload.slotLevel).toBe(0);
    expect(result.payload.maxTargets).toBe(3);

    // The retired `|| 1` default — a slotless row now refuses LOUD (null,
    // console-only per the B3-1/A5 family shape), never fabricates Bless's
    // base slot into maxTargets/the payload.
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    result = await handle({ name: 'Bless', spell: {}, automation: { type: 'bless' } }, makePlayerStats(), campaignName, mapName);
    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('blessHandler');
    errorSpy.mockRestore();
  });

  it('passes the automation object through unchanged', async () => {
    const auto = { type: 'bless', saveType: 'CHA', saveDc: 15 };

    const result = await handle(makeAction({ automation: auto }), makePlayerStats(), campaignName, mapName);

    expect(result.payload.automation).toEqual(auto);
  });

  it('returns an empty creatureTargets when no creatures are in combat', async () => {
    getCombatContext.mockResolvedValue({ creatures: [] });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

    expect(result.type).toBe('popup');
    expect(result.payload.type).toBe('bless_target_selection');
    expect(result.payload.creatureTargets).toEqual([]);
  });

  it('resolves attackerPos via resolveMapPositions(campaignName, mapName, casterName)', async () => {
    resolveMapPositions.mockResolvedValue({ attackerPos: { gridX: 5, gridY: 10 } });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

    expect(resolveMapPositions).toHaveBeenCalledWith(campaignName, mapName, 'TestCaster');
    expect(result.payload.attackerPos).toEqual({ gridX: 5, gridY: 10 });
  });

  it('reports null attackerPos and skips the resolver without a mapName', async () => {
    const result = await handle(makeAction(), makePlayerStats(), campaignName, null);

    expect(resolveMapPositions).not.toHaveBeenCalled();
    expect(result.payload.attackerPos).toBeNull();
  });
});

// ── B4-6 feature-action cast-event stamp (PP169/#398 Wave 19 extension) ──
// The feature-action 'bless:' dispatch lane bypasses executeSpellCast, so the
// central seam's lastSpellCast stamp never ran for it — the
// creature_within_5ft_casts_spell gate (gateNearbySpellCast) stayed blind.
// The handler now stamps alongside, mirroring #789's castEventSource.test.js
// producer pins: the SAME campaign-level record shape, the SYNC cached-board
// round, and the cold-cache round-1 degrade. (The blocked-cast-stamps-nothing
// principle is pinned in the popup-describe above: the no-combat-context and
// range-refusal faces both assert zero setRuntimeValue writes.)
describe('blessHandler — B4-6 feature-action cast-event stamp', () => {
  const FROZEN_NOW = 1735689600000;

  const castEventWrites = () => setRuntimeValue.mock.calls.filter((c) => c[1] === 'lastSpellCast');

  beforeEach(() => {
    vi.clearAllMocks();
    getCombatContext.mockResolvedValue({ creatures: [{ name: 'Goblin' }, { name: 'Orc' }] });
    resolveMapPositions.mockResolvedValue({});
    vi.spyOn(Date, 'now').mockReturnValue(FROZEN_NOW);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stamps the campaign lastSpellCast record for the feature-action cast with the cached-board round (the #789 record shape)', async () => {
    getCombatSummary.mockReturnValue({ round: 3, creatures: [] });

    const result = await handle(makeAction(), makePlayerStats(), campaignName, mapName);

    // The popup contract is unchanged — the stamp rides alongside it.
    expect(result.payload.type).toBe('bless_target_selection');
    expect(castEventWrites()).toEqual([[
      'campaign',
      'lastSpellCast',
      { casterName: 'TestCaster', spellName: 'Bless', round: 3, timestamp: FROZEN_NOW },
      campaignName,
    ]]);
  });

  it('degrades the record round to 1 on a cold board cache (the sync cached-board read never fetches)', async () => {
    getCombatSummary.mockReturnValue(null);

    await handle(makeAction(), makePlayerStats(), campaignName, mapName);

    const writes = castEventWrites();
    expect(writes).toHaveLength(1);
    expect(writes[0][2].round).toBe(1);
    // The stamp's round source is the SYNC cached board — never the async
    // combat-context fetcher (no per-cast fetch on the stamp seam).
    expect(getCombatSummary).toHaveBeenCalledWith(campaignName);
  });

  it('names the dispatching row in the record (spellName = action.name)', async () => {
    getCombatSummary.mockReturnValue({ round: 2, creatures: [] });

    await handle(makeAction({ name: 'Custom Bless Row' }), makePlayerStats(), campaignName, mapName);

    expect(castEventWrites()[0][2].spellName).toBe('Custom Bless Row');
  });
});
